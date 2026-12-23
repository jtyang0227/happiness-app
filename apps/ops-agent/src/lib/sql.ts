export interface Statement {
  /** 주석과 문자열 내용을 지운 문장. 공백은 하나로 줄인다 */
  sql: string;
  line: number;
}

/** 주석·문자열·$$본문$$을 먼저 떼고 `;`로 자른다. 그래야 주석 속 DROP을 문장으로, 문자열 속 `;`를 끝으로 잘못 읽지 않는다 */
const SKIP = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|(\$\w*\$)[\s\S]*?\1/g;

export function splitSql(text: string): Statement[] {
  const clean = text.replace(SKIP, (s) => `${s.startsWith("'") || s.startsWith('$') ? "''" : ' '}${'\n'.repeat(s.split('\n').length - 1)}`);
  const out: Statement[] = [];
  let from = 0;
  for (const part of clean.split(';')) {
    const lead = part.length - part.trimStart().length;
    const sql = part.trim().replace(/\s+/g, ' ');
    if (sql) out.push({ sql, line: clean.slice(0, from + lead).split('\n').length });
    from += part.length + 1;
  }
  return out;
}
