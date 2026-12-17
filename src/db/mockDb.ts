import fs from 'node:fs';
import path from 'node:path';
import {
  Column,
  SQL,
  getTableColumns,
  getTableName,
  is,
} from 'drizzle-orm';
import { PgDialect, type PgTable } from 'drizzle-orm/pg-core';

const SNAPSHOT_FILE = path.resolve(process.cwd(), '.orera-db.json');

type Row = Record<string, unknown>;
type JoinContext = Record<string, Row | null>;

const dialect = new PgDialect();

function getColMeta(col: Column): { tableName: string; colName: string } {
  return {
    tableName: getTableName(col.table),
    colName: col.name,
  };
}

function buildColumnMaps(schema: Record<string, unknown>) {
  const sqlToJs = new Map<string, Map<string, string>>();
  const tableSchemas = new Map<string, PgTable>();

  for (const val of Object.values(schema)) {
    if (val && typeof val === 'object' && Symbol.for('drizzle:Name') in val) {
      const table = val as PgTable;
      const tName = getTableName(table);
      tableSchemas.set(tName, table);
      const colMap = new Map<string, string>();
      const cols = getTableColumns(table);
      for (const [jsKey, col] of Object.entries(cols)) {
        colMap.set(col.name, jsKey);
      }
      sqlToJs.set(tName, colMap);
    }
  }

  return { sqlToJs, tableSchemas };
}

type Token =
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'and' }
  | { type: 'or' }
  | { type: 'not' }
  | { type: 'is' }
  | { type: 'null' }
  | { type: 'ilike' }
  | { type: 'like' }
  | { type: 'op'; value: string }
  | { type: 'col'; table: string; column: string }
  | { type: 'param'; index: number }
  | { type: 'ident'; value: string };

function tokenizeSql(sqlText: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < sqlText.length) {
    const ch = sqlText[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === '"') {
      const readQuoted = (): string => {
        i++; // skip opening "
        let out = '';
        while (i < sqlText.length && sqlText[i] !== '"') {
          out += sqlText[i++];
        }
        i++; // skip closing "
        return out;
      };
      const first = readQuoted();
      if (sqlText[i] === '.' && sqlText[i + 1] === '"') {
        i++; // skip .
        const second = readQuoted();
        tokens.push({ type: 'col', table: first, column: second });
      } else {
        tokens.push({ type: 'ident', value: first });
      }
      continue;
    }
    if (ch === '$') {
      i++;
      let num = '';
      while (i < sqlText.length && /\d/.test(sqlText[i])) {
        num += sqlText[i++];
      }
      tokens.push({ type: 'param', index: Number(num) - 1 });
      continue;
    }
    if (sqlText.slice(i, i + 2) === '!=' || sqlText.slice(i, i + 2) === '<>' || sqlText.slice(i, i + 2) === '<=' || sqlText.slice(i, i + 2) === '>=') {
      tokens.push({ type: 'op', value: sqlText.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if (ch === '=' || ch === '<' || ch === '>') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let word = '';
      while (i < sqlText.length && /[a-zA-Z0-9_]/.test(sqlText[i])) {
        word += sqlText[i++];
      }
      const lower = word.toLowerCase();
      if (lower === 'and') tokens.push({ type: 'and' });
      else if (lower === 'or') tokens.push({ type: 'or' });
      else if (lower === 'not') tokens.push({ type: 'not' });
      else if (lower === 'is') tokens.push({ type: 'is' });
      else if (lower === 'null') tokens.push({ type: 'null' });
      else if (lower === 'ilike') tokens.push({ type: 'ilike' });
      else if (lower === 'like') tokens.push({ type: 'like' });
      else tokens.push({ type: 'ident', value: word });
      continue;
    }
    i++;
  }

  return tokens;
}

function sqlLikeToRegex(pattern: string, caseInsensitive: boolean): RegExp {
  let regexStr = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '%') regexStr += '.*';
    else if (c === '_') regexStr += '.';
    else regexStr += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  regexStr += '$';
  return new RegExp(regexStr, caseInsensitive ? 'is' : 's');
}

function evaluateSqlPredicate(
  expr: SQL | undefined,
  ctx: JoinContext,
  sqlToJs: Map<string, Map<string, string>>,
): boolean {
  if (!expr) return true;
  const query = dialect.sqlToQuery(expr);
  const tokens = tokenizeSql(query.sql);
  const params = query.params;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const resolveValue = (tok: Token | undefined): unknown => {
    if (!tok) return undefined;
    if (tok.type === 'param') return params[tok.index];
    if (tok.type === 'null') return null;
    if (tok.type === 'col') {
      const row = ctx[tok.table];
      if (!row) return undefined;
      const jsKey = sqlToJs.get(tok.table)?.get(tok.column) ?? tok.column;
      return row[jsKey];
    }
    if (tok.type === 'ident') return tok.value;
    return undefined;
  };

  const parseOr = (): boolean => {
    let val = parseAnd();
    while (peek()?.type === 'or') {
      consume();
      const rhs = parseAnd();
      val = val || rhs;
    }
    return val;
  };

  const parseAnd = (): boolean => {
    let val = parsePrimary();
    while (peek()?.type === 'and') {
      consume();
      const rhs = parsePrimary();
      val = val && rhs;
    }
    return val;
  };

  const parsePrimary = (): boolean => {
    const tok = peek();
    if (!tok) return true;

    if (tok.type === 'lparen') {
      consume();
      const val = parseOr();
      if (peek()?.type === 'rparen') consume();
      return val;
    }

    if (tok.type === 'not') {
      consume();
      return !parsePrimary();
    }

    const lhsTok = consume();
    const lhsVal = resolveValue(lhsTok);
    const opTok = peek();

    if (!opTok) return Boolean(lhsVal);

    if (opTok.type === 'is') {
      consume();
      let negated = false;
      if (peek()?.type === 'not') {
        negated = true;
        consume();
      }
      if (peek()?.type === 'null') consume();
      const isNull = lhsVal === null || lhsVal === undefined;
      return negated ? !isNull : isNull;
    }

    if (opTok.type === 'ilike' || opTok.type === 'like') {
      consume();
      const rhsVal = resolveValue(consume());
      if (lhsVal === null || lhsVal === undefined || typeof rhsVal !== 'string') return false;
      const re = sqlLikeToRegex(rhsVal, opTok.type === 'ilike');
      return re.test(String(lhsVal));
    }

    if (opTok.type === 'op') {
      consume();
      const rhsVal = resolveValue(consume());
      if (opTok.value === '=') {
        if (lhsVal === null || lhsVal === undefined || rhsVal === null || rhsVal === undefined) {
          return false;
        }
        return lhsVal === rhsVal;
      }
      if (opTok.value === '!=' || opTok.value === '<>') {
        return lhsVal !== rhsVal;
      }
      if (opTok.value === '<') return Number(lhsVal) < Number(rhsVal);
      if (opTok.value === '>') return Number(lhsVal) > Number(rhsVal);
      if (opTok.value === '<=') return Number(lhsVal) <= Number(rhsVal);
      if (opTok.value === '>=') return Number(lhsVal) >= Number(rhsVal);
    }

    return Boolean(lhsVal);
  };

  return parseOr();
}

export function createMockDb(schema: Record<string, unknown>) {
  const { sqlToJs, tableSchemas } = buildColumnMaps(schema);
  const store = new Map<string, Row[]>();
  const sequences = new Map<string, number>();

  const loadFromDisk = () => {
    try {
      if (!fs.existsSync(SNAPSHOT_FILE)) return;
      const raw = fs.readFileSync(SNAPSHOT_FILE, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as {
        tables?: Record<string, Row[]>;
        sequences?: Record<string, number>;
      };
      if (parsed.sequences) {
        for (const [k, v] of Object.entries(parsed.sequences)) {
          if (typeof v === 'number') sequences.set(k, v);
        }
      }
      if (parsed.tables) {
        for (const [tableName, rows] of Object.entries(parsed.tables)) {
          if (!Array.isArray(rows)) continue;
          const table = tableSchemas.get(tableName);
          const cols = table ? getTableColumns(table) : null;
          const hydrated = rows.map((r) => {
            const next = { ...r };
            if (cols) {
              for (const [jsKey, col] of Object.entries(cols)) {
                if (col.dataType === 'date' && typeof next[jsKey] === 'string') {
                  const dt = new Date(next[jsKey] as string);
                  if (!Number.isNaN(dt.getTime())) next[jsKey] = dt;
                }
              }
            }
            return next;
          });
          store.set(tableName, hydrated);
        }
      }
    } catch (err) {
      console.warn('[ORERA] Could not load local DB snapshot:', err);
    }
  };

  const persistToDisk = () => {
    try {
      const tablesObj: Record<string, Row[]> = {};
      for (const [k, v] of store.entries()) {
        tablesObj[k] = v;
      }
      const seqObj: Record<string, number> = {};
      for (const [k, v] of sequences.entries()) {
        seqObj[k] = v;
      }
      const tmp = `${SNAPSHOT_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ tables: tablesObj, sequences: seqObj }));
      fs.renameSync(tmp, SNAPSHOT_FILE);
    } catch (err) {
      console.warn('[ORERA] Could not persist local DB snapshot:', err);
    }
  };

  loadFromDisk();

  const getRows = (tableName: string): Row[] => {
    let rows = store.get(tableName);
    if (!rows) {
      rows = [];
      store.set(tableName, rows);
    }
    return rows;
  };

  const nextId = (tableName: string): number => {
    const next = (sequences.get(tableName) ?? 0) + 1;
    sequences.set(tableName, next);
    return next;
  };

  const buildNewRow = (table: PgTable, input: Row): Row => {
    const tableName = getTableName(table);
    const cols = getTableColumns(table);
    const row: Row = {};

    for (const [jsKey, col] of Object.entries(cols)) {
      if (input[jsKey] !== undefined) {
        row[jsKey] = input[jsKey];
      } else if (col.primary && col.hasDefault) {
        row[jsKey] = nextId(tableName);
      } else if (col.dataType === 'date' && col.hasDefault) {
        row[jsKey] = new Date();
      } else if (col.default !== undefined && !is(col.default, SQL)) {
        row[jsKey] = structuredClone(col.default);
      } else {
        row[jsKey] = null;
      }
    }

    if (typeof row['id'] === 'number') {
      const cur = sequences.get(tableName) ?? 0;
      if (row['id'] > cur) sequences.set(tableName, row['id']);
    }

    return row;
  };

  const readProjectionValue = (
    projExpr: unknown,
    ctx: JoinContext,
    groupRows?: JoinContext[],
  ): unknown => {
    if (is(projExpr, Column)) {
      const { tableName, colName } = getColMeta(projExpr);
      const jsKey = sqlToJs.get(tableName)?.get(colName) ?? colName;
      return ctx[tableName]?.[jsKey] ?? null;
    }
    if (is(projExpr, SQL)) {
      const q = dialect.sqlToQuery(projExpr);
      if (q.sql.trim().toLowerCase().startsWith('count(')) {
        return groupRows ? groupRows.length : 0;
      }
    }
    return null;
  };

  const isCountProjection = (projection: Record<string, unknown>): boolean => {
    return Object.values(projection).some((v) => {
      if (!is(v, SQL)) return false;
      const q = dialect.sqlToQuery(v);
      return q.sql.trim().toLowerCase().startsWith('count(');
    });
  };

  const db = {
    select(projection?: Record<string, unknown>) {
      let mainTable: PgTable | null = null;
      const joins: Array<{ type: 'inner' | 'left'; table: PgTable; on: SQL }> = [];
      let whereExpr: SQL | undefined;
      let groupCols: Column[] = [];
      let orderExprs: Array<Column | SQL> = [];
      let limitCount: number | null = null;

      const execute = async (): Promise<unknown[]> => {
        if (!mainTable) return [];
        const mainName = getTableName(mainTable);
        let contexts: JoinContext[] = getRows(mainName).map((r) => ({ [mainName]: r }));

        for (const j of joins) {
          const joinName = getTableName(j.table);
          const joinRows = getRows(joinName);
          const nextContexts: JoinContext[] = [];
          for (const ctx of contexts) {
            let matched = false;
            for (const jr of joinRows) {
              const candidate: JoinContext = { ...ctx, [joinName]: jr };
              if (evaluateSqlPredicate(j.on, candidate, sqlToJs)) {
                nextContexts.push(candidate);
                matched = true;
              }
            }
            if (!matched && j.type === 'left') {
              nextContexts.push({ ...ctx, [joinName]: null });
            }
          }
          contexts = nextContexts;
        }

        if (whereExpr) {
          contexts = contexts.filter((ctx) => evaluateSqlPredicate(whereExpr, ctx, sqlToJs));
        }

        if (groupCols.length > 0) {
          const buckets = new Map<string, JoinContext[]>();
          for (const ctx of contexts) {
            const keyParts = groupCols.map((c) => {
              const { tableName, colName } = getColMeta(c);
              const jsKey = sqlToJs.get(tableName)?.get(colName) ?? colName;
              return ctx[tableName]?.[jsKey] ?? null;
            });
            const key = JSON.stringify(keyParts);
            const bucket = buckets.get(key);
            if (bucket) bucket.push(ctx);
            else buckets.set(key, [ctx]);
          }

          const groupedResults: Row[] = [];
          for (const bucket of buckets.values()) {
            const sample = bucket[0];
            if (projection) {
              const out: Row = {};
              for (const [k, expr] of Object.entries(projection)) {
                out[k] = readProjectionValue(expr, sample, bucket);
              }
              groupedResults.push(out);
            } else {
              groupedResults.push({ ...(sample[mainName] ?? {}) });
            }
          }
          return limitCount !== null ? groupedResults.slice(0, limitCount) : groupedResults;
        }

        if (projection && isCountProjection(projection)) {
          const out: Row = {};
          const sample = contexts[0] ?? {};
          for (const [k, expr] of Object.entries(projection)) {
            out[k] = readProjectionValue(expr, sample, contexts);
          }
          return [out];
        }

        if (orderExprs.length > 0) {
          const parsedOrders = orderExprs.map((expr) => {
            if (is(expr, Column)) {
              const { tableName, colName } = getColMeta(expr);
              const jsKey = sqlToJs.get(tableName)?.get(colName) ?? colName;
              return { tableName, jsKey, desc: false };
            }
            const q = dialect.sqlToQuery(expr).sql.trim();
            const isDesc = /\s+desc$/i.test(q);
            const m = q.match(/"([^"]+)"\."([^"]+)"/);
            if (m) {
              const tableName = m[1];
              const colName = m[2];
              const jsKey = sqlToJs.get(tableName)?.get(colName) ?? colName;
              return { tableName, jsKey, desc: isDesc };
            }
            return { tableName: mainName, jsKey: 'id', desc: isDesc };
          });

          contexts = [...contexts].sort((a, b) => {
            for (const ord of parsedOrders) {
              const av = a[ord.tableName]?.[ord.jsKey];
              const bv = b[ord.tableName]?.[ord.jsKey];
              if (av === bv) continue;
              if (av === null || av === undefined) return 1;
              if (bv === null || bv === undefined) return -1;
              const aVal = av instanceof Date ? av.getTime() : av;
              const bVal = bv instanceof Date ? bv.getTime() : bv;
              const cmp =
                typeof aVal === 'number' && typeof bVal === 'number'
                  ? aVal - bVal
                  : String(aVal).localeCompare(String(bVal));
              if (cmp !== 0) return ord.desc ? -cmp : cmp;
            }
            return 0;
          });
        }

        if (limitCount !== null) {
          contexts = contexts.slice(0, limitCount);
        }

        if (!projection) {
          return contexts.map((ctx) => ({ ...(ctx[mainName] ?? {}) }));
        }

        return contexts.map((ctx) => {
          const out: Row = {};
          for (const [k, expr] of Object.entries(projection)) {
            out[k] = readProjectionValue(expr, ctx);
          }
          return out;
        });
      };

      const builder = {
        from(table: PgTable) {
          mainTable = table;
          return builder;
        },
        innerJoin(table: PgTable, on: SQL) {
          joins.push({ type: 'inner', table, on });
          return builder;
        },
        leftJoin(table: PgTable, on: SQL) {
          joins.push({ type: 'left', table, on });
          return builder;
        },
        where(expr?: SQL) {
          if (expr) whereExpr = expr;
          return builder;
        },
        groupBy(...cols: Column[]) {
          groupCols = cols;
          return builder;
        },
        orderBy(...exprs: Array<Column | SQL>) {
          orderExprs = exprs;
          return builder;
        },
        limit(n: number) {
          limitCount = n;
          return builder;
        },
        then<TResult1 = unknown[], TResult2 = never>(
          onfulfilled?: ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    insert(table: PgTable) {
      let inputRows: Row[] = [];
      let conflictTarget: Column[] | null = null;
      let conflictSet: Row | null = null;

      const execute = async (): Promise<Row[]> => {
        const tableName = getTableName(table);
        const rows = getRows(tableName);
        const cols = getTableColumns(table);
        const colNameToJs = sqlToJs.get(tableName) ?? new Map<string, string>();
        const results: Row[] = [];

        for (const input of inputRows) {
          if (conflictTarget && conflictSet) {
            const targetKeys = conflictTarget.map((c) => {
              const { colName } = getColMeta(c);
              return colNameToJs.get(colName) ?? colName;
            });
            const existingIdx = rows.findIndex((r) =>
              targetKeys.every((k) => r[k] !== undefined && r[k] === input[k]),
            );
            if (existingIdx !== -1) {
              const updated = { ...rows[existingIdx] };
              for (const [k, v] of Object.entries(conflictSet)) {
                if (v !== undefined) updated[k] = v;
              }
              if ('updatedAt' in cols && conflictSet['updatedAt'] === undefined) {
                updated['updatedAt'] = new Date();
              }
              rows[existingIdx] = updated;
              results.push({ ...updated });
              continue;
            }
          }

          const created = buildNewRow(table, input);
          rows.push(created);
          results.push({ ...created });
        }

        if (results.length > 0) persistToDisk();
        return results;
      };

      const builder = {
        values(vals: Row | Row[]) {
          inputRows = Array.isArray(vals) ? vals : [vals];
          return builder;
        },
        onConflictDoUpdate(opts: { target: Column | Column[]; set: Row }) {
          conflictTarget = Array.isArray(opts.target) ? opts.target : [opts.target];
          conflictSet = opts.set;
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    update(table: PgTable) {
      let setValues: Row = {};
      let whereExpr: SQL | undefined;

      const execute = async (): Promise<Row[]> => {
        const tableName = getTableName(table);
        const rows = getRows(tableName);
        const updatedRows: Row[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (evaluateSqlPredicate(whereExpr, { [tableName]: row }, sqlToJs)) {
            const next = { ...row };
            for (const [k, v] of Object.entries(setValues)) {
              if (v !== undefined) {
                next[k] = v;
              }
            }
            rows[i] = next;
            updatedRows.push({ ...next });
          }
        }

        if (updatedRows.length > 0) persistToDisk();
        return updatedRows;
      };

      const builder = {
        set(vals: Row) {
          setValues = vals;
          return builder;
        },
        where(expr?: SQL) {
          if (expr) whereExpr = expr;
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },

    delete(table: PgTable) {
      let whereExpr: SQL | undefined;

      const execute = async (): Promise<Row[]> => {
        const tableName = getTableName(table);
        const rows = getRows(tableName);
        const deleted: Row[] = [];
        const remaining: Row[] = [];

        for (const row of rows) {
          if (evaluateSqlPredicate(whereExpr, { [tableName]: row }, sqlToJs)) {
            deleted.push({ ...row });
          } else {
            remaining.push(row);
          }
        }

        store.set(tableName, remaining);
        if (deleted.length > 0) persistToDisk();
        return deleted;
      };

      const builder = {
        where(expr?: SQL) {
          if (expr) whereExpr = expr;
          return builder;
        },
        returning() {
          return builder;
        },
        then<TResult1 = Row[], TResult2 = never>(
          onfulfilled?: ((value: Row[]) => TResult1 | PromiseLike<TResult1>) | null,
          onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
        ) {
          return execute().then(onfulfilled, onrejected);
        },
      };

      return builder;
    },
  };

  void tableSchemas;
  return db;
}
