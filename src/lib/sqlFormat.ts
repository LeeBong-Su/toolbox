// SQL 정리 (sql-formatter). 쓰는 방언만 import해서 번들을 줄인다.
import { formatDialect, mariadb, mysql, plsql, postgresql, sql, sqlite, tidb, transactsql } from 'sql-formatter';

export const DIALECTS = {
  mysql: { label: 'MySQL', dialect: mysql },
  mariadb: { label: 'MariaDB', dialect: mariadb },
  tidb: { label: 'TiDB', dialect: tidb },
  plsql: { label: 'Oracle (PL/SQL)', dialect: plsql },
  postgresql: { label: 'PostgreSQL', dialect: postgresql },
  transactsql: { label: 'SQL Server (T-SQL)', dialect: transactsql },
  sqlite: { label: 'SQLite', dialect: sqlite },
  sql: { label: '표준 SQL', dialect: sql },
} as const;

export type DialectId = keyof typeof DIALECTS;
export type KeywordCase = 'upper' | 'lower' | 'preserve';

export interface SqlFormatOptions {
  dialect: DialectId;
  keywordCase: KeywordCase;
  indent: 2 | 4 | 'tab';
}

export function formatSql(input: string, opt: SqlFormatOptions): string {
  try {
    return formatDialect(input, {
      dialect: DIALECTS[opt.dialect].dialect,
      keywordCase: opt.keywordCase,
      tabWidth: opt.indent === 'tab' ? 4 : opt.indent,
      useTabs: opt.indent === 'tab',
      linesBetweenQueries: 1,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const pos = /line (\d+) column (\d+)/.exec(msg);
    throw new Error(pos ? `${pos[1]}번째 줄 ${pos[2]}번째 칸 근처에서 SQL을 해석하지 못했어요` : `SQL을 해석하지 못했어요: ${msg.split('\n')[0]}`);
  }
}
