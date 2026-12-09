import csv
import io
import os
import re
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import and_, func, inspect, or_, select
from sqlalchemy.orm import Session, selectinload

from .database import Base, SessionLocal, engine, get_db
from .auth import _hash_password, admin_email_allowlist, get_current_auth_user, require_admin, router as auth_router
from .member import router as member_router
from .models import (
    AdminEmail,
    Address,
    AuthUser,
    AuthUser,
    Email,
    Form,
    FormField,
    Household,
    HouseholdMembership,
    LookupOption,
    Note,
    NoteCategory,
    Organization,
    Person,
    PhoneNumber,
    SavedList,
    Workflow,
)
from .schemas import (
    AdminEmailCreate,
    AdminPasswordUpdate,
    HouseholdCreate,
    FormCreate,
    FormStatusUpdate,
    NamedResourceCreate,
    NoteCreate,
    PersonCreate,
    PersonUpdate,
    SavedListCriteria,
    SavedListCondition,
    SavedListCreate,
)
from .serializers import household_summary, note_summary, person_detail, person_summary


app = FastAPI(title="People Management API", version="1.0.0")
app.include_router(auth_router, prefix="/api")
app.include_router(member_router, prefix="/api")
staff_api = APIRouter(dependencies=[Depends(require_admin)])
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ORG_ID = 1


def ensure_option(db: Session, kind: str, value: str | None):
    if not value:
        return None
    normalized = value.strip()
    if not normalized:
        return None
    option = db.scalar(
        select(LookupOption).where(
            LookupOption.organization_id == ORG_ID,
            LookupOption.kind == kind,
            func.lower(LookupOption.value) == normalized.lower(),
        )
    )
    if option is None:
        option = LookupOption(organization_id=ORG_ID, kind=kind, value=normalized)
        db.add(option)
        db.flush()
    return option


def load_person_query():
    return select(Person).options(
        selectinload(Person.emails),
        selectinload(Person.phones),
        selectinload(Person.addresses),
        selectinload(Person.membership_type),
        selectinload(Person.marital_status),
        selectinload(Person.notes).selectinload(Note.category),
        selectinload(Person.household_links).selectinload(HouseholdMembership.household),
    )


def find_person(db: Session, person_id: int):
    person = db.scalar(
        load_person_query().where(
            Person.id == person_id,
            Person.organization_id == ORG_ID,
            Person.deleted_at.is_(None),
        )
    )
    if person is None:
        raise HTTPException(status_code=404, detail="Person not found")
    return person


def create_contact_rows(db: Session, person: Person, payload):
    if payload.email:
        db.add(Email(person=person, address=str(payload.email).strip(), is_primary=True))
    if payload.phone and payload.phone.strip():
        db.add(PhoneNumber(person=person, e164=payload.phone.strip(), is_primary=True))
    if any((payload.street_line_1, payload.street_line_2, payload.city, payload.state, payload.zip)):
        db.add(Address(
            person=person,
            street_line_1=payload.street_line_1,
            street_line_2=payload.street_line_2,
            city=payload.city,
            state=payload.state,
            zip=payload.zip,
            country_code=payload.country_code,
            is_primary=True,
        ))


def default_org(db: Session):
    org = db.get(Organization, ORG_ID)
    configured_name = os.getenv("PMS_ORGANIZATION_NAME", "").strip()
    if org is None:
        org = Organization(
            id=ORG_ID,
            name=configured_name,
        )
        db.add(org)
        db.flush()
    elif configured_name:
        org.name = configured_name
    db.commit()
    return org


@app.on_event("startup")
def initialize_database():
    Base.metadata.create_all(bind=engine)
    auth_user_columns = {column["name"] for column in inspect(engine).get_columns("auth_users")}
    if "password_hash" not in auth_user_columns:
        with engine.begin() as connection:
            connection.exec_driver_sql("ALTER TABLE auth_users ADD COLUMN password_hash VARCHAR(256)")
    if engine.dialect.name == "sqlite":
        auth_user_columns = {column["name"] for column in inspect(engine).get_columns("auth_users")}
        with engine.begin() as connection:
            if "person_id" not in auth_user_columns:
                connection.exec_driver_sql(
                    "ALTER TABLE auth_users ADD COLUMN person_id INTEGER REFERENCES people(id) ON DELETE SET NULL"
                )
            connection.exec_driver_sql(
                "CREATE INDEX IF NOT EXISTS ix_auth_users_person_id ON auth_users (person_id)"
            )
        form_columns = {column["name"] for column in inspect(engine).get_columns("forms")}
        form_column_definitions = {
            "archived_at": "DATETIME",
            "deleted_at": "DATETIME",
            "login_required": "BOOLEAN NOT NULL DEFAULT 0",
            "notify_submitter": "BOOLEAN NOT NULL DEFAULT 0",
            "allow_household_members": "BOOLEAN NOT NULL DEFAULT 0",
        }
        with engine.begin() as connection:
            for column, definition in form_column_definitions.items():
                if column not in form_columns:
                    connection.exec_driver_sql(f"ALTER TABLE forms ADD COLUMN {column} {definition}")
        list_columns = {column["name"] for column in inspect(engine).get_columns("lists")}
        list_column_definitions = {
            "rules": "JSON NOT NULL DEFAULT '[]'",
            "match_mode": "VARCHAR(10) NOT NULL DEFAULT 'all'",
            "include_inactive": "BOOLEAN NOT NULL DEFAULT 0",
        }
        with engine.begin() as connection:
            for column, definition in list_column_definitions.items():
                if column not in list_columns:
                    connection.exec_driver_sql(f"ALTER TABLE lists ADD COLUMN {column} {definition}")
    with SessionLocal() as db:
        default_org(db)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/organization")
def organization(db: Session = Depends(get_db)):
    org = db.get(Organization, ORG_ID)
    return {
        "name": org.name if org else "",
        "time_zone": org.time_zone if org else "",
    }


@staff_api.get("/api/dashboard")
def dashboard(db: Session = Depends(get_db)):
    active_people = db.scalar(select(func.count(Person.id)).where(
        Person.organization_id == ORG_ID,
        Person.deleted_at.is_(None),
        Person.status == "active",
    )) or 0
    inactive_people = db.scalar(select(func.count(Person.id)).where(
        Person.organization_id == ORG_ID,
        Person.deleted_at.is_(None),
        Person.status == "inactive",
    )) or 0
    children = db.scalar(select(func.count(Person.id)).where(
        Person.organization_id == ORG_ID,
        Person.deleted_at.is_(None),
        Person.is_child.is_(True),
    )) or 0
    household_count = db.scalar(select(func.count(Household.id)).where(Household.organization_id == ORG_ID)) or 0
    members = db.scalars(
        load_person_query().where(Person.organization_id == ORG_ID, Person.deleted_at.is_(None))
        .order_by(Person.created_at.desc()).limit(5)
    ).all()
    gender_counts = db.execute(
        select(Person.gender, func.count(Person.id))
        .where(Person.organization_id == ORG_ID, Person.deleted_at.is_(None), Person.status == "active")
        .group_by(Person.gender)
    ).all()
    age_bands = [(0, 3, "0-3"), (4, 11, "4-11"), (12, 18, "12-18"), (19, 25, "19-25"),
                 (26, 35, "26-35"), (36, 50, "36-50"), (51, 64, "51-64"), (65, None, "65+")]
    age_groups = [{"label": label, "counts": {}} for _, _, label in age_bands]
    demographic_profiles = db.execute(
        select(Person.birthdate, Person.gender)
        .where(Person.organization_id == ORG_ID, Person.deleted_at.is_(None), Person.status == "active")
    ).all()
    today = date.today()
    for birthdate, gender in demographic_profiles:
        if not birthdate:
            continue
        age = today.year - birthdate.year - ((today.month, today.day) < (birthdate.month, birthdate.day))
        band_index = next(
            (index for index, (minimum, maximum, _) in enumerate(age_bands)
             if age >= minimum and (maximum is None or age <= maximum)),
            None,
        )
        if band_index is not None:
            gender_label = (gender or "").strip() or "Unassigned"
            counts = age_groups[band_index]["counts"]
            counts[gender_label] = counts.get(gender_label, 0) + 1
    membership_counts = db.execute(
        select(LookupOption.value, func.count(Person.id))
        .select_from(Person)
        .outerjoin(LookupOption, Person.membership_type_id == LookupOption.id)
        .where(Person.organization_id == ORG_ID, Person.deleted_at.is_(None), Person.status == "active")
        .group_by(LookupOption.value)
    ).all()
    normalized_first = func.lower(func.coalesce(
        func.nullif(func.trim(Person.given_name), ""),
        func.trim(Person.first_name),
    ))
    normalized_last = func.lower(func.trim(Person.last_name))
    duplicate_groups = (
        select(normalized_first, normalized_last)
        .where(
            Person.organization_id == ORG_ID,
            Person.deleted_at.is_(None),
            normalized_last != "",
        )
        .group_by(normalized_first, normalized_last)
        .having(func.count(Person.id) > 1)
        .subquery()
    )
    potential_duplicate_count = db.scalar(select(func.count()).select_from(duplicate_groups)) or 0
    return {
        "organization": db.get(Organization, ORG_ID).name,
        "people_count": active_people,
        "inactive_count": inactive_people,
        "children_count": children,
        "household_count": household_count,
        "gender_counts": [{"label": label or "Unassigned", "count": count} for label, count in gender_counts],
        "age_groups": age_groups,
        "membership_counts": [{"label": label or "Unassigned", "count": count} for label, count in membership_counts],
        "potential_duplicate_count": potential_duplicate_count,
        "recent_people": [person_summary(person) for person in members],
    }


@staff_api.get("/api/people")
def list_people(
    search: str = Query(default="", max_length=120),
    status: str = Query(default="active", pattern="^(active|inactive|all)$"),
    gender: str | None = Query(default=None, max_length=30),
    is_child: bool | None = Query(default=None),
    birthday: date | None = Query(default=None),
    anniversary: date | None = Query(default=None),
    min_age: int | None = Query(default=None, ge=0, le=130),
    max_age: int | None = Query(default=None, ge=0, le=130),
    directory_status: str | None = Query(default=None, max_length=80),
    grade: int | None = Query(default=None, ge=0, le=20),
    marital_status: str | None = Query(default=None, max_length=100),
    membership_type: str | None = Query(default=None, max_length=100),
    db: Session = Depends(get_db),
):
    if min_age is not None and max_age is not None and min_age > max_age:
        raise HTTPException(status_code=422, detail="Minimum age cannot exceed maximum age")
    query = load_person_query().where(Person.organization_id == ORG_ID, Person.deleted_at.is_(None))
    if status != "all":
        query = query.where(Person.status == status)
    if gender and gender.strip():
        query = query.where(func.lower(Person.gender) == gender.strip().lower())
    if is_child is not None:
        query = query.where(Person.is_child.is_(is_child))
    if birthday:
        query = query.where(
            func.extract("month", Person.birthdate) == birthday.month,
            func.extract("day", Person.birthdate) == birthday.day,
        )
    if anniversary:
        query = query.where(
            func.extract("month", Person.anniversary) == anniversary.month,
            func.extract("day", Person.anniversary) == anniversary.day,
        )
    today = date.today()
    if min_age is not None:
        try:
            oldest_birthdate = today.replace(year=today.year - min_age)
        except ValueError:
            oldest_birthdate = today.replace(year=today.year - min_age, day=28)
        query = query.where(Person.birthdate <= oldest_birthdate)
    if max_age is not None:
        try:
            youngest_birthdate = today.replace(year=today.year - max_age - 1)
        except ValueError:
            youngest_birthdate = today.replace(year=today.year - max_age - 1, day=28)
        query = query.where(Person.birthdate > youngest_birthdate)
    if directory_status and directory_status.strip():
        query = query.where(func.lower(Person.directory_status).like(f"%{directory_status.strip().lower()}%"))
    if grade is not None:
        query = query.where(Person.grade == grade)
    if marital_status and marital_status.strip():
        query = query.where(Person.marital_status.has(
            func.lower(LookupOption.value) == marital_status.strip().lower()
        ))
    if membership_type and membership_type.strip():
        query = query.where(Person.membership_type.has(
            func.lower(LookupOption.value) == membership_type.strip().lower()
        ))
    cleaned = search.strip()
    if cleaned:
        pattern = f"%{cleaned.lower()}%"
        query = query.outerjoin(Email, Email.person_id == Person.id).outerjoin(PhoneNumber, PhoneNumber.person_id == Person.id).outerjoin(Address, Address.person_id == Person.id)
        query = query.where(or_(
            func.lower(Person.first_name).like(pattern),
            func.lower(Person.last_name).like(pattern),
            func.lower(func.coalesce(Person.nickname, "")).like(pattern),
            func.lower(Email.address).like(pattern),
            PhoneNumber.e164.like(f"%{cleaned}%"),
            func.lower(func.coalesce(Address.street_line_1, "")).like(pattern),
            func.lower(func.coalesce(Address.city, "")).like(pattern),
        )).distinct()
    people = db.scalars(query.order_by(Person.last_name, Person.first_name)).unique().all()
    return {"count": len(people), "people": [person_summary(person) for person in people]}


@staff_api.post("/api/people", status_code=201)
def create_person(payload: PersonCreate, db: Session = Depends(get_db)):
    if payload.status not in {"active", "inactive"}:
        raise HTTPException(status_code=422, detail="Status must be active or inactive")
    person = Person(
        organization_id=ORG_ID,
        first_name=payload.first_name.strip(),
        last_name=payload.last_name.strip(),
        given_name=payload.given_name,
        middle_name=payload.middle_name,
        nickname=payload.nickname,
        birthdate=payload.birthdate,
        anniversary=payload.anniversary,
        gender=payload.gender,
        is_child=payload.is_child,
        grade=payload.grade,
        graduation_year=payload.graduation_year,
        medical_notes=payload.medical_notes,
        status=payload.status,
        membership_type=ensure_option(db, "membership_type", payload.membership_type),
        marital_status=ensure_option(db, "marital_status", payload.marital_status),
    )
    db.add(person)
    db.flush()
    create_contact_rows(db, person, payload)
    db.commit()
    return person_detail(find_person(db, person.id))


@staff_api.get("/api/people/{person_id:int}")
def get_person(person_id: int, db: Session = Depends(get_db)):
    return person_detail(find_person(db, person_id))


@staff_api.patch("/api/people/{person_id:int}")
def update_person(person_id: int, payload: PersonUpdate, db: Session = Depends(get_db)):
    person = find_person(db, person_id)
    values = payload.model_dump(exclude_unset=True)
    if values.get("status") is not None and values["status"] not in {"active", "inactive"}:
        raise HTTPException(status_code=422, detail="Status must be active or inactive")
    for key in ("membership_type", "marital_status"):
        if key in values:
            option = ensure_option(db, key, values.pop(key))
            setattr(person, key, option)
    contact_fields = {"email", "phone", "street_line_1", "street_line_2", "city", "state", "zip", "country_code"}
    for key, value in values.items():
        if key not in contact_fields:
            setattr(person, key, value)
    if "email" in values:
        for item in person.emails:
            item.is_primary = False
        if values["email"]:
            email = next((item for item in person.emails if item.address.lower() == str(values["email"]).lower()), None)
            if email is None:
                email = Email(person=person, address=str(values["email"]).strip())
            email.is_primary = True
    if "phone" in values:
        for item in person.phones:
            item.is_primary = False
        if values["phone"]:
            phone = next((item for item in person.phones if item.e164 == values["phone"]), None)
            if phone is None:
                phone = PhoneNumber(person=person, e164=values["phone"].strip())
            phone.is_primary = True
    address_keys = {"street_line_1", "street_line_2", "city", "state", "zip", "country_code"}
    if address_keys.intersection(values):
        address = next((item for item in person.addresses if item.is_primary), None)
        if address is None:
            address = Address(person=person, is_primary=True)
        for key in address_keys.intersection(values):
            setattr(address, key, values[key])
    db.commit()
    return person_detail(find_person(db, person.id))


@staff_api.delete("/api/people/{person_id:int}", status_code=204)
def archive_person(person_id: int, db: Session = Depends(get_db)):
    person = find_person(db, person_id)
    person.status = "inactive"
    db.commit()
    return Response(status_code=204)


@staff_api.get("/api/people/{person_id:int}/notes")
def list_notes(person_id: int, db: Session = Depends(get_db)):
    person = find_person(db, person_id)
    return [note_summary(note) for note in sorted(person.notes, key=lambda note: note.created_at, reverse=True)]


@staff_api.post("/api/people/{person_id:int}/notes", status_code=201)
def create_note(person_id: int, payload: NoteCreate, db: Session = Depends(get_db)):
    person = find_person(db, person_id)
    category = db.scalar(select(NoteCategory).where(
        NoteCategory.organization_id == ORG_ID,
        func.lower(NoteCategory.name) == payload.category.strip().lower(),
    ))
    if category is None:
        category = NoteCategory(organization_id=ORG_ID, name=payload.category.strip())
        db.add(category)
        db.flush()
    note = Note(person_id=person.id, note_category_id=category.id, body=payload.body.strip(), display_date=payload.display_date or date.today())
    db.add(note)
    db.commit()
    db.refresh(note)
    return note_summary(note)


@staff_api.get("/api/households")
def list_households(search: str = Query(default="", max_length=120), db: Session = Depends(get_db)):
    query = select(Household).options(
        selectinload(Household.memberships).selectinload(HouseholdMembership.person).selectinload(Person.emails),
        selectinload(Household.memberships).selectinload(HouseholdMembership.person).selectinload(Person.phones),
        selectinload(Household.memberships).selectinload(HouseholdMembership.person).selectinload(Person.addresses),
        selectinload(Household.memberships).selectinload(HouseholdMembership.person).selectinload(Person.membership_type),
        selectinload(Household.memberships).selectinload(HouseholdMembership.person).selectinload(Person.marital_status),
    ).where(Household.organization_id == ORG_ID)
    if search.strip():
        query = query.where(func.lower(Household.name).like(f"%{search.strip().lower()}%"))
    households = db.scalars(query.order_by(Household.name)).unique().all()
    return [household_summary(household) for household in households]


@staff_api.post("/api/households", status_code=201)
def create_household(payload: HouseholdCreate, db: Session = Depends(get_db)):
    household = Household(organization_id=ORG_ID, name=payload.name.strip())
    db.add(household)
    db.flush()
    members = db.scalars(select(Person).where(
        Person.organization_id == ORG_ID,
        Person.id.in_(payload.member_ids),
        Person.deleted_at.is_(None),
    )).all() if payload.member_ids else []
    if len(members) != len(set(payload.member_ids)):
        raise HTTPException(status_code=422, detail="One or more selected people do not exist")
    for index, person in enumerate(members):
        db.add(HouseholdMembership(
            household=household,
            person=person,
            household_role="Primary contact" if index == 0 else "Member",
        ))
    if members:
        household.primary_contact_id = members[0].id
    db.commit()
    return {"id": household.id, "name": household.name, "members": [person_summary(person) for person in members]}


def saved_list_rule_expression(rule: SavedListCondition):
    operator = rule.operator
    value = rule.value.strip()
    string_fields = {
        "given_name", "first_name", "middle_name", "last_name", "nickname",
        "gender", "status", "directory_status", "medical_notes",
    }
    text_operators = {"is", "is_not", "contains", "is_empty", "is_not_empty"}
    allowed_operators = {
        **{field: text_operators for field in string_fields},
        "email": text_operators,
        "phone": text_operators,
        "address": text_operators,
        "street_address": text_operators,
        "city": text_operators,
        "province": text_operators,
        "postal_code": text_operators,
        "country": text_operators,
        "notes": text_operators,
        "gender": {"is", "is_not", "is_empty", "is_not_empty"},
        "status": {"is", "is_not"},
        "membership_type": {"is", "is_not", "is_empty", "is_not_empty"},
        "marital_status": {"is", "is_not", "is_empty", "is_not_empty"},
        "person_type": {"is"},
        "grade": {"is", "greater_than", "less_than", "is_empty", "is_not_empty"},
        "graduation_year": {"is", "greater_than", "less_than", "is_empty", "is_not_empty"},
        "age": {"is", "greater_than", "less_than", "is_empty", "is_not_empty"},
        "birthdate": {"on", "before", "after", "is_empty", "is_not_empty"},
        "birthday_any_year": {"on", "is_empty", "is_not_empty"},
        "anniversary": {"on", "before", "after", "is_empty", "is_not_empty"},
        "anniversary_any_year": {"on", "is_empty", "is_not_empty"},
        "created_at": {"on", "before", "after", "is_empty", "is_not_empty"},
        "updated_at": {"on", "before", "after", "is_empty", "is_not_empty"},
        "households": {"is", "is_not"},
    }
    if operator not in allowed_operators[rule.field]:
        raise HTTPException(status_code=422, detail=f"Unsupported condition for {rule.field}")
    if operator not in {"is_empty", "is_not_empty"} and not value:
        raise HTTPException(status_code=422, detail="A value is required for this list rule")

    def text_filter(column):
        if operator == "is_empty":
            return column.is_(None)
        if operator == "is_not_empty":
            return column.is_not(None)
        normalized = func.lower(column)
        target = value.lower()
        if operator == "is":
            return normalized == target
        if operator == "is_not":
            return or_(column.is_(None), normalized != target)
        escaped = target.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        return normalized.like(f"%{escaped}%", escape="\\")

    if rule.field in string_fields:
        return text_filter(getattr(Person, rule.field))
    if rule.field in {"email", "phone"}:
        if rule.field == "email":
            relation = Person.emails
            column = Email.address
            primary_filter = Email.is_primary.is_(True)
            related_value = lambda condition: relation.any(and_(primary_filter, condition))
        elif rule.field == "phone":
            relation = Person.phones
            column = PhoneNumber.e164
            primary_filter = PhoneNumber.is_primary.is_(True)
            related_value = lambda condition: relation.any(and_(primary_filter, condition))
        if operator == "is_empty":
            return ~related_value(column.is_not(None))
        if operator == "is_not_empty":
            return related_value(column.is_not(None))
        if operator == "is_not":
            return ~related_value(func.lower(column) == value.lower())
        return related_value(text_filter(column))
    if rule.field in {"address", "street_address", "city", "province", "postal_code", "country"}:
        relation = Person.addresses
        primary_filter = Address.is_primary.is_(True)
        related_value = lambda condition: relation.any(and_(primary_filter, condition))
        address_columns = {
            "street_address": (Address.street_line_1,),
            "city": (Address.city,),
            "province": (Address.state,),
            "postal_code": (Address.zip,),
            "country": (Address.country_code,),
        }
        columns = address_columns.get(rule.field, (
            Address.street_line_1, Address.street_line_2, Address.city,
            Address.state, Address.zip, Address.country_code,
        ))
        if operator == "is_empty":
            return ~relation.any(and_(primary_filter, or_(*(item.is_not(None) for item in columns))))
        if operator == "is_not_empty":
            return relation.any(and_(primary_filter, or_(*(item.is_not(None) for item in columns))))
        if operator == "is_not":
            matches = or_(*(func.lower(item) == value.lower() for item in columns))
            return ~related_value(matches)
        return related_value(or_(*(text_filter(item) for item in columns)))
    if rule.field in {"membership_type", "marital_status"}:
        relationship = getattr(Person, rule.field)
        if operator == "is_empty":
            return ~relationship.has()
        if operator == "is_not_empty":
            return relationship.has()
        condition = relationship.has(func.lower(LookupOption.value) == value.lower())
        return ~condition if operator == "is_not" else condition
    if rule.field == "person_type":
        if value not in {"adult", "child"}:
            raise HTTPException(status_code=422, detail="Person type must be adult or child")
        return Person.is_child.is_(value == "child")
    if rule.field == "households":
        if value.lower() not in {"true", "false"}:
            raise HTTPException(status_code=422, detail="Choose yes or no for households")
        matches = Person.household_links.any()
        if value.lower() == "false":
            matches = ~matches
        return matches if operator == "is" else ~matches
    if rule.field == "notes":
        note_match = Person.notes.any(text_filter(Note.body))
        if operator == "is_empty":
            return ~Person.notes.any()
        if operator == "is_not_empty":
            return Person.notes.any()
        if operator == "is_not":
            return ~Person.notes.any(func.lower(Note.body) == value.lower())
        return note_match
    if rule.field in {"grade", "graduation_year", "age"}:
        if operator == "is_empty":
            return Person.birthdate.is_(None) if rule.field == "age" else getattr(Person, rule.field).is_(None)
        if operator == "is_not_empty":
            return Person.birthdate.is_not(None) if rule.field == "age" else getattr(Person, rule.field).is_not(None)
        try:
            number = int(value)
        except ValueError as error:
            raise HTTPException(status_code=422, detail="Enter a whole number for this list rule") from error
        if rule.field == "age":
            if not 0 <= number <= 130:
                raise HTTPException(status_code=422, detail="Age must be between 0 and 130")
            today = date.today()

            def age_cutoff(years: int) -> date:
                try:
                    return today.replace(year=today.year - years)
                except ValueError:
                    return today.replace(year=today.year - years, day=28)

            if operator == "is":
                return and_(Person.birthdate <= age_cutoff(number), Person.birthdate > age_cutoff(number + 1))
            if operator == "greater_than":
                return Person.birthdate <= age_cutoff(number + 1)
            return Person.birthdate > age_cutoff(number)
        if rule.field == "grade" and not 0 <= number <= 20:
            raise HTTPException(status_code=422, detail="Grade must be between 0 and 20")
        if rule.field == "graduation_year" and not 1900 <= number <= 2150:
            raise HTTPException(status_code=422, detail="Graduation year must be between 1900 and 2150")
        column = getattr(Person, rule.field)
        if operator == "is":
            return column == number
        return column > number if operator == "greater_than" else column < number
    if rule.field in {"birthdate", "birthday_any_year", "anniversary", "anniversary_any_year", "created_at", "updated_at"}:
        column_name = {
            "birthday_any_year": "birthdate",
            "anniversary_any_year": "anniversary",
        }.get(rule.field, rule.field)
        column = getattr(Person, column_name)
        nullable_column = func.date(column) if rule.field in {"created_at", "updated_at"} else column
        if operator == "is_empty":
            return nullable_column.is_(None)
        if operator == "is_not_empty":
            return nullable_column.is_not(None)
        try:
            rule_date = date.fromisoformat(value)
        except ValueError as error:
            raise HTTPException(status_code=422, detail="Enter a valid date for this list rule") from error
        if rule.field in {"birthday_any_year", "anniversary_any_year"}:
            return and_(func.extract("month", column) == rule_date.month, func.extract("day", column) == rule_date.day)
        if operator == "on":
            return nullable_column == rule_date
        return nullable_column < rule_date if operator == "before" else nullable_column > rule_date
    raise HTTPException(status_code=422, detail="Unsupported list rule")


@staff_api.post("/api/lists/preview")
def preview_saved_list(payload: SavedListCriteria, db: Session = Depends(get_db)):
    query = select(func.count(Person.id)).where(
        Person.organization_id == ORG_ID,
        Person.deleted_at.is_(None),
    )
    if not payload.include_inactive:
        query = query.where(Person.status == "active")
    include_expressions = []
    exclude_expressions = []
    for rule in payload.rules:
        if not rule.conditions:
            continue
        conditions = [saved_list_rule_expression(condition) for condition in rule.conditions]
        expression = and_(*conditions) if payload.match_mode == "all" else or_(*conditions)
        (include_expressions if rule.include else exclude_expressions).append(expression)
    if include_expressions:
        query = query.where(or_(*include_expressions))
    if exclude_expressions:
        query = query.where(~or_(*exclude_expressions))
    return {"count": db.scalar(query) or 0}


@staff_api.get("/api/lists")
def list_saved_lists(db: Session = Depends(get_db)):
    items = db.scalars(select(SavedList).where(SavedList.organization_id == ORG_ID).order_by(SavedList.name)).all()
    return [{
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "rules": item.rules or [],
        "match_mode": item.match_mode,
        "include_inactive": item.include_inactive,
    } for item in items]


@staff_api.post("/api/lists", status_code=201)
def create_saved_list(payload: SavedListCreate, db: Session = Depends(get_db)):
    item = SavedList(
        organization_id=ORG_ID,
        name=payload.name.strip(),
        description=payload.description,
        category=payload.category,
        rules=[rule.model_dump() for rule in payload.rules],
        match_mode=payload.match_mode,
        include_inactive=payload.include_inactive,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "rules": item.rules,
        "match_mode": item.match_mode,
        "include_inactive": item.include_inactive,
    }


@staff_api.get("/api/forms")
def list_forms(
    search: str = Query(default="", max_length=120),
    status: str = Query(default="open", pattern="^(open|closed|archived|deleted|all)$"),
    db: Session = Depends(get_db),
):
    query = select(Form).where(Form.organization_id == ORG_ID)
    if status == "open":
        query = query.where(Form.active.is_(True), Form.archived_at.is_(None), Form.deleted_at.is_(None))
    elif status == "closed":
        query = query.where(Form.active.is_(False), Form.archived_at.is_(None), Form.deleted_at.is_(None))
    elif status == "archived":
        query = query.where(Form.archived_at.is_not(None), Form.deleted_at.is_(None))
    elif status == "deleted":
        query = query.where(Form.deleted_at.is_not(None))
    if search.strip():
        query = query.where(func.lower(Form.name).like(f"%{search.strip().lower()}%"))
    items = db.scalars(query.order_by(Form.name)).all()
    return [
        {
            "id": item.id,
            "name": item.name,
            "description": item.description,
            "category": item.category,
            "active": item.active,
            "archived_at": item.archived_at,
            "deleted_at": item.deleted_at,
            "submission_count": 0,
            "last_submission_at": None,
            "created_at": item.created_at,
        }
        for item in items
    ]


@staff_api.get("/api/forms/{form_id}")
def get_form(form_id: int, db: Session = Depends(get_db)):
    item = db.scalar(select(Form).where(Form.id == form_id, Form.organization_id == ORG_ID))
    if item is None:
        raise HTTPException(status_code=404, detail="Form not found")
    fields = db.scalars(
        select(FormField).where(FormField.form_id == item.id).order_by(FormField.sequence, FormField.id)
    ).all()
    return {
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "active": item.active,
        "login_required": item.login_required,
        "notify_submitter": item.notify_submitter,
        "allow_household_members": item.allow_household_members,
        "fields": [
            {
                "id": field.id,
                "field_type": field.field_type,
                "label": field.label,
                "description": field.description,
                "required": field.required,
                "settings": field.settings,
            }
            for field in fields
        ],
    }


@staff_api.patch("/api/forms/{form_id}/status")
def update_form_status(form_id: int, payload: FormStatusUpdate, db: Session = Depends(get_db)):
    item = db.scalar(select(Form).where(Form.id == form_id, Form.organization_id == ORG_ID))
    if item is None:
        raise HTTPException(status_code=404, detail="Form not found")

    now = datetime.now(timezone.utc)
    item.active = payload.status == "open"
    item.archived_at = now if payload.status == "archived" else None
    item.deleted_at = now if payload.status == "deleted" else None
    db.commit()
    db.refresh(item)
    return {"id": item.id, "active": item.active, "archived_at": item.archived_at, "deleted_at": item.deleted_at}


@staff_api.post("/api/forms", status_code=201)
def create_form(payload: FormCreate, db: Session = Depends(get_db)):
    base_slug = re.sub(r"[^a-z0-9]+", "-", payload.name.strip().lower()).strip("-") or "form"
    slug = base_slug
    suffix = 2
    while db.scalar(select(Form.id).where(Form.organization_id == ORG_ID, Form.slug == slug)):
        slug = f"{base_slug}-{suffix}"
        suffix += 1
    item = Form(
        organization_id=ORG_ID,
        name=payload.name.strip(),
        description=payload.description,
        category=payload.category,
        slug=slug,
        active=payload.active and not payload.archived,
        archived_at=datetime.now(timezone.utc) if payload.archived else None,
        login_required=payload.login_required,
        notify_submitter=payload.notify_submitter,
        allow_household_members=payload.allow_household_members,
    )
    db.add(item)
    db.flush()
    fields = [
        FormField(
            form_id=item.id,
            field_type=field.field_type,
            label=field.label.strip(),
            description=field.description,
            required=field.required,
            sequence=sequence,
            settings=field.settings,
        )
        for sequence, field in enumerate(payload.fields)
    ]
    db.add_all(fields)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "name": item.name,
        "description": item.description,
        "category": item.category,
        "active": item.active,
        "archived_at": item.archived_at,
        "created_at": item.created_at,
        "fields": [
            {
                "id": field.id,
                "field_type": field.field_type,
                "label": field.label,
                "description": field.description,
                "required": field.required,
                "settings": field.settings,
            }
            for field in fields
        ],
    }


@staff_api.get("/api/workflows")
def list_workflows(db: Session = Depends(get_db)):
    items = db.scalars(select(Workflow).where(Workflow.organization_id == ORG_ID).order_by(Workflow.name)).all()
    return [{"id": item.id, "name": item.name, "category": item.category} for item in items]


@staff_api.post("/api/workflows", status_code=201)
def create_workflow(payload: NamedResourceCreate, db: Session = Depends(get_db)):
    item = Workflow(organization_id=ORG_ID, name=payload.name.strip(), category=payload.category)
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id, "name": item.name, "category": item.category}


@staff_api.get("/api/people/export.csv")
def export_people(db: Session = Depends(get_db)):
    people = db.scalars(load_person_query().where(
        Person.organization_id == ORG_ID,
        Person.deleted_at.is_(None),
    ).order_by(Person.last_name, Person.first_name)).unique().all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["First name", "Last name", "Email", "Phone", "Gender", "Status", "Membership type"])
    for person in people:
        summary = person_summary(person)
        writer.writerow([
            person.first_name,
            person.last_name,
            summary["email"] or "",
            summary["phone"] or "",
            person.gender or "",
            person.status,
            summary["membership_type"] or "",
        ])
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="people.csv"'},
    )


@staff_api.get("/api/admins")
def list_admins(db: Session = Depends(get_db)):
    environment_emails = {
        email.strip().lower()
        for email in os.getenv("PMS_ADMIN_EMAILS", "").split(",")
        if email.strip()
    }
    database_admins = db.scalars(select(AdminEmail).order_by(func.lower(AdminEmail.email))).all()
    admins = [
        {
            "id": None,
            "email": email,
            "source": "environment",
            "created_at": None,
        }
        for email in sorted(environment_emails)
    ]
    admins.extend(
        {
            "id": admin.id,
            "email": admin.email,
            "source": "dashboard",
            "created_at": admin.created_at,
        }
        for admin in database_admins
        if admin.email.lower() not in environment_emails
    )
    return admins


@staff_api.post("/api/admins", status_code=201)
def create_admin(
    payload: AdminEmailCreate,
    request_user: AuthUser = Depends(get_current_auth_user),
    db: Session = Depends(get_db),
):
    email = str(payload.email).strip().lower()
    if email in admin_email_allowlist(db):
        raise HTTPException(status_code=409, detail="This email already has administrator access.")
    admin = AdminEmail(email=email, created_by=request_user.email.lower())
    db.add(admin)
    if payload.password:
        user = db.scalar(select(AuthUser).where(func.lower(AuthUser.email) == email))
        if user is None:
            user = AuthUser(email=email, person_id=None)
            db.add(user)
        user.password_hash = _hash_password(payload.password)
    db.commit()
    db.refresh(admin)
    return {
        "id": admin.id,
        "email": admin.email,
        "source": "dashboard",
        "created_at": admin.created_at,
    }


@staff_api.delete("/api/admins/{admin_id:int}", status_code=204)
def delete_admin(
    admin_id: int,
    request_user: AuthUser = Depends(get_current_auth_user),
    db: Session = Depends(get_db),
):
    admin = db.get(AdminEmail, admin_id)
    if admin is None:
        raise HTTPException(status_code=404, detail="Dashboard-managed administrator not found.")
    if admin.email.lower() not in {
        email.strip().lower()
        for email in os.getenv("PMS_ADMIN_EMAILS", "").split(",")
        if email.strip()
    } and len(admin_email_allowlist(db)) <= 1:
        raise HTTPException(status_code=409, detail="At least one administrator must remain.")
    if admin.email.lower() == request_user.email.lower() and len(admin_email_allowlist(db)) <= 1:
        raise HTTPException(status_code=409, detail="You cannot remove your own only administrator access.")
    db.delete(admin)
    db.commit()
    return Response(status_code=204)


@staff_api.patch("/api/admins/{admin_id:int}/password")
def update_admin_password(
    admin_id: int,
    payload: AdminPasswordUpdate,
    db: Session = Depends(get_db),
):
    admin = db.get(AdminEmail, admin_id)
    if admin is None:
        raise HTTPException(status_code=404, detail="Dashboard-managed administrator not found.")
    user = db.scalar(select(AuthUser).where(func.lower(AuthUser.email) == admin.email.lower()))
    if user is None:
        user = AuthUser(email=admin.email, person_id=None)
        db.add(user)
    user.password_hash = _hash_password(payload.password)
    db.commit()
    return {"detail": "Administrator password updated."}


app.include_router(staff_api)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)
