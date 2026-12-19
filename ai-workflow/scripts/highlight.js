const escape = require('markdown-it')().utils.escapeHtml;

const C_KEYWORDS = [
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
  'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long',
  'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
  'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while', '_Bool',
  '__u8', '__u16', '__u32', '__u64', '__s8', '__s16', '__s32', '__s64',
  'u8', 'u16', 'u32', 'u64', 's8', 's16', 's32', 's64',
  'constexpr', 'nullptr', 'namespace', 'class', 'public', 'private', 'template', 'using', 'bool',
];

const SHELL_KEYWORDS = [
  'sudo', 'bpftool', 'clang', 'gcc', 'make', 'dd', 'rm', 'mv', 'cp', 'ls', 'cat',
  'cd', 'mkdir', 'mount', 'umount', 'echo', 'export', 'source', 'ip', 'tc', 'perf',
  'bpftrace', 'node', 'python3', 'curl', 'git', 'grep', 'awk', 'sed', 'sleep',
  'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while', 'case',
  'esac', 'function', 'local', 'return',
];

const words = list => list.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

const C_RULES = new RegExp([
  '(?<comment>//[^\\n]*|/\\*[\\s\\S]*?\\*/)',
  '(?<string>"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\')',
  '(?<keywordMacro>\\b[A-Z][A-Z_0-9]+(?=\\s*\\())',
  '(?<constant>\\b[A-Z][A-Z_0-9]+\\b)',
  '(?<header>(?<=^[ \\t]*#[ \\t]*include[ \\t]+)<[^>\\n]+>)',
  `(?<keyword>^[ \\t]*#[ \\t]*(?:include|define|if|ifdef|ifndef|elif|else|endif|undef|pragma|error|warning|line)\\b|\\b(?:${words(C_KEYWORDS)})\\b)`,
  '(?<number>\\b(?:0x[\\da-fA-F]+|\\d+(?:\\.\\d+)?)\\b)',
].join('|'), 'gm');

const SHELL_RULES = new RegExp([
  '(?<comment>#[^\\n]*)',
  '(?<string>"(?:\\\\.|[^"\\\\])*"|\'[^\']*\')',
  `(?<keyword>\\b(?:${words(SHELL_KEYWORDS)})\\b)`,
  '(?<number>\\b\\d+(?:\\.\\d+)?\\b)',
].join('|'), 'g');

const ASM_RULES = /(?<comment>;[^\n]*)|(?<keyword>\b(?:exit|lock|call|goto)\b)|(?<number>\b(?:0x[\da-fA-F]+|\d+)\b)/g;

const LABELS = {
  bash: 'Bash', sh: 'Bash', shell: 'Bash', zsh: 'Bash',
  c: 'C', h: 'C', cpp: 'C++', 'c++': 'C++',
  text: 'Output', txt: 'Output',
  asm: 'Assembly', json: 'JSON', yaml: 'YAML', js: 'JavaScript', ts: 'TypeScript',
  html: 'HTML', css: 'CSS', md: 'Markdown', python: 'Python', py: 'Python',
};

function languageLabel(language) {
  const key = String(language ?? '').trim().toLowerCase();
  return LABELS[key] ?? (key ? key[0].toUpperCase() + key.slice(1) : 'Code');
}

function isOutput(language) {
  return ['text', 'txt'].includes(String(language ?? '').trim().toLowerCase());
}

function tokenize(code, pattern) {
  let html = '';
  let last = 0;
  for (const match of code.matchAll(pattern)) {
    if (match.index > last) html += escape(code.slice(last, match.index));
    const group = match.groups ?? {};
    const className = group.comment ? 'tk-c' : group.string || group.header ? 'tk-s'
      : group.keyword || group.keywordMacro ? 'tk-k' : group.number || group.constant ? 'tk-n' : null;
    if (className) html += `<span class="${className}">${escape(match[0])}</span>`;
    else html += escape(match[0]);
    last = match.index + match[0].length;
  }
  return html + escape(code.slice(last));
}

function highlightCode(code, language) {
  const text = String(code ?? '').replace(/\n$/, '');
  const key = String(language ?? '').trim().toLowerCase();
  if (!text) return '';
  if (key === 'asm') return tokenize(text, ASM_RULES);
  if (isOutput(key)) return escape(text);
  if (['c', 'h', 'cpp', 'c++'].includes(key)) return tokenize(text, C_RULES);
  if (['bash', 'sh', 'shell', 'zsh'].includes(key)) return tokenize(text, SHELL_RULES);
  return escape(text);
}

module.exports = { highlightCode, isOutput, languageLabel };
