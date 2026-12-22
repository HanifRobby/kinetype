from pydantic import BaseModel

from kinetype.modules.identity.schemas import Password


class AccountDeletion(BaseModel):
    password: Password
