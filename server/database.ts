import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

interface StatementResult {
  meta: { changes: number };
}

export class SqlStatement {
  constructor(
    readonly connection: DatabaseSync,
    readonly sql: string,
    readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: SQLInputValue[]): SqlStatement {
    return new SqlStatement(this.connection, this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    return (
      (this.connection.prepare(this.sql).get(...this.values) as
        T | undefined) ?? null
    );
  }

  async all<T>(): Promise<{ results: T[] }> {
    return {
      results: this.connection.prepare(this.sql).all(...this.values) as T[],
    };
  }

  execute(): StatementResult {
    const result = this.connection.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }

  async run(): Promise<StatementResult> {
    return this.execute();
  }
}

export class SqlDatabase {
  private readonly connection: DatabaseSync;

  constructor(filename: string, migrationsDirectory = resolve("drizzle")) {
    mkdirSync(dirname(filename), { recursive: true });
    this.connection = new DatabaseSync(filename);
    this.connection.exec(
      "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
    );
    this.connection.exec(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
    );
    for (const name of readdirSync(migrationsDirectory)
      .filter((file) => /^\d+_.+\.sql$/.test(file))
      .sort()) {
      if (
        this.connection
          .prepare("SELECT name FROM schema_migrations WHERE name = ?")
          .get(name)
      )
        continue;
      this.connection.exec("BEGIN IMMEDIATE");
      try {
        this.connection.exec(
          readFileSync(join(migrationsDirectory, name), "utf8"),
        );
        this.connection
          .prepare(
            "INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)",
          )
          .run(name, new Date().toISOString());
        this.connection.exec("COMMIT");
      } catch (error) {
        this.connection.exec("ROLLBACK");
        this.connection.close();
        throw error;
      }
    }
  }

  prepare(sql: string): SqlStatement {
    return new SqlStatement(this.connection, sql);
  }

  async batch(statements: SqlStatement[]): Promise<StatementResult[]> {
    this.connection.exec("BEGIN IMMEDIATE");
    try {
      // No awaits inside the transaction: another request cannot interleave.
      const results = statements.map((statement) => {
        if (statement.connection !== this.connection)
          throw new Error("Statements must use the same database.");
        return statement.execute();
      });
      this.connection.exec("COMMIT");
      return results;
    } catch (error) {
      this.connection.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    this.connection.close();
  }
}

export function dataDirectory(): string {
  return resolve(process.env.DATA_DIR || ".data");
}

const state = globalThis as typeof globalThis & {
  workspaceDatabase?: SqlDatabase;
};

export function database(): SqlDatabase {
  return (state.workspaceDatabase ??= new SqlDatabase(
    join(dataDirectory(), "workspace.sqlite"),
  ));
}
