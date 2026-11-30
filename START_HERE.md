# Start here

## 1. Open this folder in Claude Code

```
cd essie-prototype
claude
```

(or add the folder as a root folder in your Claude Code app).

## 2. Paste this first prompt

```
Read CLAUDE.md, then every file in docs/ in order, then data/README.md.
Summarise in a few lines what you will build and the order you will build it in.
Then do M0 and M1 from docs/07-prototype-spec.md: scaffold the project (TypeScript,
Vitest, Vite + React), add the npm scripts, and write the loader and validation for
the files in data/. Run data/check_personas.py as the check:data script.
Stop after M1 and show me what passes.
```

## 3. Then, one step at a time

- "Continue with M2 and M3. Write the tests first."
- Review after M3. Then "Continue with M4 to M6."
- Review after M6. Then "Continue with M7 and M8."
- Finally "Do M9 and write how to demo it."

## Where the decisions live

`docs/06-decisions.md` lists what is decided and what is open. If Claude Code asks a question, the answer is probably there.
