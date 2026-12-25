from alembic import context
from sqlalchemy import create_engine

import app.models  # noqa: F401  (regista as tabelas em Base.metadata)
from app.core.database import Base, connect_args, database_url

# O utilizador e a password vêm do ambiente, não do alembic.ini.
engine = create_engine(database_url("pymysql"), connect_args=connect_args())
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
