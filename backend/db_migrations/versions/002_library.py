from alembic import op

from app.schema_v1 import LIBRARY

revision = "002"
down_revision = "001"


def upgrade():
    for statement in LIBRARY.split(";"):
        if statement.strip():
            op.execute(statement)
