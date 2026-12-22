from pydantic import BaseModel

from kinetype.modules.identity.schemas import Password


class AccountDeletion(BaseModel):
    password: Password


class PasswordChange(BaseModel):
    current_password: Password
    new_password: Password
