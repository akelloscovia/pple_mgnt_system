from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .auth import get_current_auth_user
from .database import get_db
from .models import Address, AuthUser, Household, HouseholdMembership, Person, PhoneNumber
from .schemas import MemberContactUpdate


router = APIRouter()


def _linked_person(user: AuthUser, db: Session) -> Person:
    if user.person_id is None:
        raise HTTPException(status_code=403, detail="This account is not linked to a People profile.")
    person = db.get(Person, user.person_id)
    if person is None or person.deleted_at is not None:
        raise HTTPException(status_code=403, detail="This People profile is unavailable.")
    return person


def _member_profile(user: AuthUser, person: Person, db: Session) -> dict:
    primary_phone = next((phone for phone in person.phones if phone.is_primary), None)
    primary_address = next((address for address in person.addresses if address.is_primary), None)
    household_links = db.scalars(
        select(HouseholdMembership)
        .where(
            HouseholdMembership.person_id == person.id,
            HouseholdMembership.pending.is_(False),
        )
        .options(
            selectinload(HouseholdMembership.household)
            .selectinload(Household.memberships)
            .selectinload(HouseholdMembership.person)
        )
    ).all()

    households = []
    for link in household_links:
        members = [
            {
                "person_id": member.person.id,
                "name": " ".join(
                    part for part in (member.person.nickname or member.person.first_name, member.person.last_name) if part
                ),
                "role": member.household_role,
            }
            for member in link.household.memberships
            if not member.pending and member.person.deleted_at is None
        ]
        households.append({
            "name": link.household.name,
            "members": members,
        })

    return {
        "person_id": person.id,
        "first_name": person.nickname or person.first_name,
        "last_name": person.last_name,
        "verified_email": user.email,
        "phone": primary_phone.e164 if primary_phone else "",
        "street_line_1": primary_address.street_line_1 if primary_address else "",
        "street_line_2": primary_address.street_line_2 if primary_address else "",
        "city": primary_address.city if primary_address else "",
        "state": primary_address.state if primary_address else "",
        "zip": primary_address.zip if primary_address else "",
        "country_code": primary_address.country_code if primary_address else "",
        "households": households,
    }


@router.get("/member/profile")
def get_member_profile(
    user: AuthUser = Depends(get_current_auth_user),
    db: Session = Depends(get_db),
):
    person = _linked_person(user, db)
    return _member_profile(user, person, db)


@router.patch("/member/profile")
def update_member_profile(
    payload: MemberContactUpdate,
    user: AuthUser = Depends(get_current_auth_user),
    db: Session = Depends(get_db),
):
    person = _linked_person(user, db)
    values = payload.model_dump(exclude_unset=True)

    if "phone" in values:
        primary_phone = next((phone for phone in person.phones if phone.is_primary), None)
        phone_value = (values["phone"] or "").strip()
        if not phone_value:
            if primary_phone is not None:
                db.delete(primary_phone)
        elif primary_phone is not None:
            primary_phone.e164 = phone_value
        else:
            db.add(PhoneNumber(person_id=person.id, e164=phone_value, is_primary=True))

    address_fields = {
        "street_line_1",
        "street_line_2",
        "city",
        "state",
        "zip",
        "country_code",
    }
    if address_fields.intersection(values):
        primary_address = next((address for address in person.addresses if address.is_primary), None)
        if primary_address is None and any(values.get(key) for key in address_fields):
            primary_address = Address(person_id=person.id, is_primary=True)
            db.add(primary_address)
        if primary_address is not None:
            for key in address_fields.intersection(values):
                value = values[key]
                if isinstance(value, str):
                    value = value.strip() or None
                    if key == "country_code" and value:
                        value = value.upper()
                setattr(primary_address, key, value)

    person.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(person)
    return _member_profile(user, person, db)
