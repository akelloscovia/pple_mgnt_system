from .models import Household, Note, Person


def person_summary(person: Person):
    primary_email = next((item.address for item in person.emails if item.is_primary), None)
    primary_phone = next((item.e164 for item in person.phones if item.is_primary), None)
    primary_address = next((item for item in person.addresses if item.is_primary), None)
    address = None
    if primary_address:
        address = ", ".join(
            part for part in (
                primary_address.street_line_1,
                primary_address.city,
                primary_address.state,
                primary_address.zip,
            ) if part
        )
    return {
        "id": person.id,
        "first_name": person.first_name,
        "last_name": person.last_name,
        "full_name": " ".join(part for part in (person.nickname or person.first_name, person.last_name) if part),
        "birthdate": person.birthdate,
        "gender": person.gender,
        "is_child": person.is_child,
        "membership_type": person.membership_type.value if person.membership_type else None,
        "marital_status": person.marital_status.value if person.marital_status else None,
        "status": person.status,
        "email": primary_email,
        "phone": primary_phone,
        "address": address,
        "created_at": person.created_at,
        "updated_at": person.updated_at,
    }


def person_detail(person: Person):
    result = person_summary(person)
    result.update({
        "given_name": person.given_name,
        "middle_name": person.middle_name,
        "nickname": person.nickname,
        "anniversary": person.anniversary,
        "grade": person.grade,
        "graduation_year": person.graduation_year,
        "medical_notes": person.medical_notes,
        "emails": [
            {"id": item.id, "address": item.address, "location": item.location, "is_primary": item.is_primary}
            for item in person.emails
        ],
        "phones": [
            {"id": item.id, "number": item.e164, "location": item.location, "is_primary": item.is_primary}
            for item in person.phones
        ],
        "addresses": [
            {
                "id": item.id,
                "street_line_1": item.street_line_1,
                "street_line_2": item.street_line_2,
                "city": item.city,
                "state": item.state,
                "zip": item.zip,
                "country_code": item.country_code,
                "location": item.location,
                "is_primary": item.is_primary,
            }
            for item in person.addresses
        ],
        "households": [
            {"id": link.household.id, "name": link.household.name, "role": link.household_role}
            for link in person.household_links
        ],
        "notes": [note_summary(item) for item in sorted(person.notes, key=lambda note: note.created_at, reverse=True)],
    })
    return result


def note_summary(note: Note):
    return {
        "id": note.id,
        "body": note.body,
        "category": note.category.name,
        "display_date": note.display_date,
        "created_at": note.created_at,
    }


def household_summary(household: Household):
    return {
        "id": household.id,
        "name": household.name,
        "members": [
            {
                **person_summary(link.person),
                "role": link.household_role,
            }
            for link in household.memberships
        ],
    }
