from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ContactInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    street_line_1: str | None = Field(default=None, max_length=180)
    street_line_2: str | None = Field(default=None, max_length=180)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    zip: str | None = Field(default=None, max_length=24)
    country_code: str | None = Field(default=None, max_length=2)


class PersonCreate(ContactInput):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    given_name: str | None = None
    middle_name: str | None = None
    nickname: str | None = None
    birthdate: date | None = None
    anniversary: date | None = None
    gender: str | None = None
    is_child: bool = False
    grade: int | None = None
    graduation_year: int | None = None
    medical_notes: str | None = None
    membership_type: str | None = None
    marital_status: str | None = None
    status: str = "active"


class PersonUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    first_name: str | None = Field(default=None, min_length=1, max_length=100)
    last_name: str | None = Field(default=None, min_length=1, max_length=100)
    given_name: str | None = None
    middle_name: str | None = None
    nickname: str | None = None
    birthdate: date | None = None
    anniversary: date | None = None
    gender: str | None = None
    is_child: bool | None = None
    grade: int | None = None
    graduation_year: int | None = None
    medical_notes: str | None = None
    membership_type: str | None = None
    marital_status: str | None = None
    status: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    street_line_1: str | None = None
    street_line_2: str | None = None
    city: str | None = None
    state: str | None = None
    zip: str | None = None
    country_code: str | None = None


class NoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=10000)
    category: str = Field(default="General", min_length=1, max_length=100)
    display_date: date | None = None


class HouseholdCreate(BaseModel):
    name: str = Field(min_length=1, max_length=180)
    member_ids: list[int] = Field(default_factory=list)


class SavedListCondition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    field: str = Field(pattern="^(given_name|first_name|middle_name|last_name|nickname|email|phone|address|street_address|city|province|postal_code|country|gender|person_type|status|membership_type|marital_status|directory_status|grade|graduation_year|age|birthdate|birthday_any_year|anniversary|anniversary_any_year|created_at|updated_at|households|medical_notes|notes)$")
    operator: str = Field(pattern="^(is|is_not|contains|greater_than|less_than|on|before|after|is_empty|is_not_empty)$")
    value: str = Field(default="", max_length=180)


class SavedListRule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    include: bool = True
    subject: str = Field(default="people", pattern="^people$")
    conditions: list[SavedListCondition] = Field(default_factory=list, max_length=50)


class SavedListCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rules: list[SavedListRule] = Field(default_factory=list, max_length=50)
    match_mode: str = Field(default="all", pattern="^(all|any)$")
    include_inactive: bool = False


class SavedListCreate(SavedListCriteria):
    name: str = Field(min_length=1, max_length=140)
    description: str | None = None
    category: str | None = None


class NamedResourceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=140)
    description: str | None = None
    category: str | None = None


class FormStatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|closed|archived|deleted)$")


class FormFieldCreate(BaseModel):
    field_type: str = Field(pattern="^(phone_number|address|birthdate|gender|school|grade|primary_campus|medical_note|custom|notes|marital_status|anniversary_date|household_members|single_checkbox|checkboxes|dropdown|text|paragraph|date|file|section_heading|number|single_line)$")
    label: str = Field(min_length=1, max_length=140)
    description: str | None = Field(default=None, max_length=600)
    required: bool = False
    settings: dict[str, Any] = Field(default_factory=dict)


class FormCreate(NamedResourceCreate):
    fields: list[FormFieldCreate] = Field(default_factory=list, max_length=100)
    active: bool = True
    archived: bool = False
    login_required: bool = False
    notify_submitter: bool = False
    allow_household_members: bool = False


class EmailLoginRequest(BaseModel):
    email: EmailStr


class AdminEmailCreate(BaseModel):
    email: EmailStr
    password: str | None = Field(default=None, min_length=10, max_length=128)


class AdminPasswordUpdate(BaseModel):
    password: str = Field(min_length=10, max_length=128)


class PasswordSetupLinkRequest(BaseModel):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")
    password: str = Field(min_length=10, max_length=128)


class PasswordLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class PasswordSetupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    password: str = Field(min_length=10, max_length=128)


class MemberContactUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    phone: str | None = Field(default=None, max_length=40)
    street_line_1: str | None = Field(default=None, max_length=180)
    street_line_2: str | None = Field(default=None, max_length=180)
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    zip: str | None = Field(default=None, max_length=24)
    country_code: str | None = Field(default=None, max_length=2)
