import unittest

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.member import get_member_profile, update_member_profile
from app.models import (
    Address,
    AuthUser,
    Email,
    Household,
    HouseholdMembership,
    Organization,
    Person,
    PhoneNumber,
)
from app.schemas import MemberContactUpdate


class MemberProfileTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

        organization = Organization(name="Test Community")
        self.db.add(organization)
        self.db.flush()
        self.person = Person(
            organization_id=organization.id,
            first_name="Jordan",
            last_name="Member",
            medical_notes="Private medical information",
        )
        household_member = Person(
            organization_id=organization.id,
            first_name="Casey",
            last_name="Member",
        )
        self.db.add_all([self.person, household_member])
        self.db.flush()
        self.user = AuthUser(email="jordan@example.com", person_id=self.person.id)
        household = Household(organization_id=organization.id, name="Member Household")
        self.db.add_all([
            self.user,
            household,
            Email(person_id=self.person.id, address=self.user.email, is_primary=True),
            PhoneNumber(person_id=self.person.id, e164="+15551234567", is_primary=True),
            Address(person_id=self.person.id, street_line_1="1 Main St", city="Kampala", is_primary=True),
        ])
        self.db.flush()
        self.db.add_all([
            HouseholdMembership(household_id=household.id, person_id=self.person.id, household_role="Adult"),
            HouseholdMembership(household_id=household.id, person_id=household_member.id, household_role="Child"),
        ])
        self.db.commit()

    def test_profile_only_exposes_linked_contact_and_household_summary(self):
        profile = get_member_profile(self.user, self.db)

        self.assertEqual(profile["verified_email"], "jordan@example.com")
        self.assertEqual(profile["phone"], "+15551234567")
        self.assertEqual(profile["city"], "Kampala")
        self.assertNotIn("medical_notes", profile)
        self.assertEqual(profile["households"][0]["name"], "Member Household")
        self.assertEqual(
            {member["name"] for member in profile["households"][0]["members"]},
            {"Jordan Member", "Casey Member"},
        )
        self.assertNotIn("email", profile["households"][0]["members"][0])

    def test_member_can_update_contact_details_without_changing_identity(self):
        profile = update_member_profile(
            MemberContactUpdate(phone=" +256700000000 ", city=" Entebbe ", country_code="ug"),
            self.user,
            self.db,
        )

        self.assertEqual(profile["phone"], "+256700000000")
        self.assertEqual(profile["city"], "Entebbe")
        self.assertEqual(profile["country_code"], "UG")
        self.assertEqual(profile["verified_email"], "jordan@example.com")

    def test_member_update_schema_rejects_sensitive_or_identity_fields(self):
        for field in ("email", "medical_notes", "status", "household_id"):
            with self.subTest(field=field):
                with self.assertRaises(ValidationError):
                    MemberContactUpdate(**{field: "not allowed"})

    def test_unlinked_admin_cannot_use_member_profile(self):
        admin = AuthUser(email="admin@example.com")
        with self.assertRaises(HTTPException) as raised:
            get_member_profile(admin, self.db)
        self.assertEqual(raised.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
