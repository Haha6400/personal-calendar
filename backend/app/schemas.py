import uuid
from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

HEX_COLOR = r"^#[0-9a-fA-F]{6}$"
Status = Literal["todo", "doing", "done", "delayed"]


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    color: str = Field(pattern=HEX_COLOR)


class CategoryPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=50)
    color: str | None = Field(default=None, pattern=HEX_COLOR)
    visible: bool | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    color: str
    visible: bool


class TaskIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    year: int = Field(ge=1900, le=9999)
    month: int | None = Field(default=None, ge=1, le=12)   # null = whole year
    week: int | None = Field(default=None, ge=1, le=6)     # row of the month calendar; null = whole month
    day: int | None = Field(default=None, ge=1, le=31)     # null = whole week (or month)
    start_time: time | None = None
    end_time: time | None = None
    category_id: uuid.UUID | None = None
    location: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=5000)
    status: Status = "todo"


class TaskPatch(BaseModel):
    """Only the fields that are sent are changed; send "day": null to move a task to the whole month."""

    text: str | None = Field(default=None, min_length=1, max_length=500)
    done: bool | None = None
    year: int | None = Field(default=None, ge=1900, le=9999)
    month: int | None = Field(default=None, ge=1, le=12)
    week: int | None = Field(default=None, ge=1, le=6)
    day: int | None = Field(default=None, ge=1, le=31)
    start_time: time | None = None
    end_time: time | None = None
    category_id: uuid.UUID | None = None
    location: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=5000)
    status: Status | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    text: str
    year: int
    month: int | None
    week: int | None
    day: int | None
    start_time: time | None
    end_time: time | None
    done: bool
    status: Status
    category_id: uuid.UUID | None
    location: str | None
    note: str | None
    created_at: datetime


class BulkIn(BaseModel):
    """The import: tasks to create at once, all put in a new category when one is given."""
    tasks: list[TaskIn] = Field(min_length=1, max_length=300)
    new_category: CategoryIn | None = None


class BulkOut(BaseModel):
    category: CategoryOut | None
    tasks: list[TaskOut]


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    task_id: uuid.UUID | None
    kind: str
    text: str
    when_text: str
    day: date
    seen: bool
    created_at: datetime


class SyncIn(BaseModel):
    """The user's local date and time: deadlines are local, the server does not know the time zone."""
    now: datetime


class SyncOut(BaseModel):
    notifications: list[NotificationOut]
    tasks: list[TaskOut]   # tasks that just became "delayed"


class ExportIn(BaseModel):
    kind: Literal["year", "month"]
    ratio: Literal["16:9", "3:4"]
    year: int = Field(ge=1900, le=9998)   # a month's last week may reach into the next year
    month: int | None = Field(default=None, ge=1, le=12)
    today: date   # the user's local date, printed on the page
    look: Literal["green", "poster"] = "green"   # the app's mode, which the page takes over

    @model_validator(mode="after")
    def _month_of_kind(self):
        if (self.kind == "month") != (self.month is not None):
            raise ValueError("Kế hoạch tháng cần có tháng, kế hoạch năm thì không")
        return self


class ExportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    kind: str
    ratio: str
    year: int
    month: int | None
    created_at: datetime
    updated_at: datetime


class TickIn(BaseModel):
    task_id: uuid.UUID
    done: bool
