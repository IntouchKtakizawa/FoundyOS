/** Tiny, dependency-free syntax highlighter used by Foundy Code for its editor overlay. */
const KEYWORDS = new Set([
  'import', 'from', 'export', 'default', 'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'class', 'extends', 'new', 'this', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'interface', 'type', 'enum', 'implements', 'public', 'private', 'readonly', 'true', 'false', 'null', 'undefined', 'def', 'lambda', 'None', 'True', 'False', 'elif', 'pass', 'with', 'as', 'in', 'not', 'and', 'or', 'yield',
]);

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function codeToHtml(source: string, filename = ''): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const lineComments = ext === 'py' || ext === 'sh' || ext === 'yml' || ext === 'yaml' ? /#.*$/ : /\/\/.*$/;
  // Tokenise line by line so a stray quote or comment never swallows the rest of the file.
  return source
    .split('\n')
    .map((line) => {
      if (ext === 'md') {
        // Markdown is shown as plain escaped text, with ATX headings accented.
        const heading = /^(#{1,6})(\s.*)?$/.exec(line);
        if (heading) {
          return `<span class="tok-keyword">${escapeHtml(heading[1])}</span>${heading[2] ? escapeHtml(heading[2]) : ''}`;
        }
        return escapeHtml(line);
      }
      let rest = line;
      let comment = '';
      if (ext !== 'md') {
        const match = lineComments.exec(line);
        if (match) {
          rest = line.slice(0, match.index);
          comment = line.slice(match.index);
        }
      }
      let html = '';
      const tokenPattern = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\sA-Za-z_$\d"']+)/g;
      let found: RegExpExecArray | null;
      while ((found = tokenPattern.exec(rest))) {
        const [text, string, number, word, space, punctuation] = found;
        if (string) html += `<span class="tok-string">${escapeHtml(string)}</span>`;
        else if (number) html += `<span class="tok-number">${escapeHtml(number)}</span>`;
        else if (word) {
          if (ext === 'md' && /^#+$/.test(word)) html += `<span class="tok-keyword">${escapeHtml(word)}</span>`;
          else if (KEYWORDS.has(word)) html += `<span class="tok-keyword">${escapeHtml(word)}</span>`;
          else if (/^[A-Z]/.test(word)) html += `<span class="tok-type">${escapeHtml(word)}</span>`;
          else html += escapeHtml(word);
        } else if (space) html += space;
        else if (punctuation) html += `<span class="tok-punct">${escapeHtml(punctuation)}</span>`;
        else html += escapeHtml(text);
      }
      if (comment) html += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
      return html;
    })
    .join('\n');
}
