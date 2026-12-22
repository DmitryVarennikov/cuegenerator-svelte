// The repo's own ESLint rules, loaded by eslint.config.mjs as the `local` plugin.

const directive =
  /^\s*(eslint-disable-next-line|eslint-disable-line|eslint-disable|eslint-enable)(?:\s+([\s\S]*?))?\s*$/;
const exceptionFormat = /^(\S[\s\S]*?); expires (\d{4}-\d{2}-\d{2}); approved-by: (\S+)$/;

/**
 * An exception to a guarded rule (`no-console` and the like) is one line, with a reason, an expiry date and who
 * approved it: `// eslint-disable-next-line no-console -- <reason>; expires YYYY-MM-DD; approved-by: <name>`. Reports a
 * disable of a guarded rule for a whole block or file (`eslint-disable`), one without that description, one whose date
 * is not a real date, and one whose date has passed (so lint fails on the day after it expires). Who approved it can't
 * be checked here: review does that.
 */
const datedException = {
  meta: {
    type: 'problem',
    docs: { description: 'Exceptions to guarded rules go on one line, with a reason, an expiry date and an approver' },
    schema: [{ type: 'object', properties: { rules: { type: 'array', items: { type: 'string' } } } }]
  },
  create(context) {
    const guarded = new Set(context.options[0]?.rules ?? []);
    const today = new Date().toISOString().slice(0, 10);
    const check = (comment, html) => {
      const match = directive.exec(comment.value);
      if (!match) return;
      const [, kind, rest = ''] = match;
      const [ruleList, ...descriptionParts] = ` ${rest}`.split(/\s--\s/);
      const description = descriptionParts.join(' -- ').trim();
      const named = ruleList
        .split(',')
        .map(rule => rule.trim())
        .filter(Boolean);
      // eslint-comments/no-unlimited-disable sees only JavaScript comments, not a component's markup
      if (html && named.length === 0 && kind !== 'eslint-enable') {
        context.report({ loc: comment.loc, message: `${kind} with no rule switches off every rule: name the rule.` });
        return;
      }
      const rules = named.filter(rule => guarded.has(rule));
      if (rules.length === 0) return;
      const report = message => context.report({ loc: comment.loc, message: `${rules.join(', ')}: ${message}` });
      if (kind === 'eslint-disable' || kind === 'eslint-enable') {
        report('an exception covers one line only: use eslint-disable-next-line on the line before the call.');
        return;
      }
      const format = exceptionFormat.exec(description);
      if (!format) {
        report('the exception needs `-- <reason>; expires YYYY-MM-DD; approved-by: <name>`.');
        return;
      }
      const expires = format[2];
      const valid = !Number.isNaN(Date.parse(expires)) && new Date(expires).toISOString().slice(0, 10) === expires;
      if (!valid) report(`expires ${expires} is not a date.`);
      else if (expires < today) report(`the exception expired on ${expires}: remove the call or renew the approval.`);
    };
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) check(comment, false);
      },
      // a component's markup comments (`<!-- eslint-disable-next-line no-console -->`), which svelte-eslint-parser
      // keeps out of getAllComments() and eslint-plugin-svelte's comment-directive applies all the same
      SvelteHTMLComment(node) {
        check(node, true);
      }
    };
  }
};

export default { meta: { name: 'local' }, rules: { 'dated-exception': datedException } };
