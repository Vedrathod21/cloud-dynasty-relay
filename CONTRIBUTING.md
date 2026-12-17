# Contributing Guidelines

Thank you for your interest in contributing!

---

## How to Contribute

1. Fork the repository.
2. Clone your fork.
3. Create a new branch.
4. Make your changes.
5. Test your changes.
6. Commit your changes.
7. Open a Pull Request.

---

## Code Guidelines

- Write clean and readable code.
- Follow existing coding conventions.
- Add comments where necessary.
- Update documentation when needed.
- Test before submitting changes.

---

## Verification Checklist Before Opening a PR

Before submitting a Pull Request, please verify locally:

```bash
npm run lint
npm run build
npx tsx -e "import { runAllTests } from './src/tests/runner'; runAllTests().then(r => console.log(r.filter(x => x.status === 'passed').length + '/' + r.length + ' passed'));"
```

Ensure all `T01–T15` tests pass and avoid introducing claims of live GPU RAM migration or terms-of-service bypasses.

---

## Reporting Issues

Use GitHub Issues (`.github/ISSUE_TEMPLATE/bug_report.md`) to report bugs or suggest features.

Thank you for helping improve this project!
