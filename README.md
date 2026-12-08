# transifex-pull-request-action

A Github Action that fetches translations from transifex and proposes a pull request to merge these.

## Usage

```yaml
name: Retrieve i18n from Transifex

on:
  workflow_dispatch:
  schedule:
    - cron: '0 */6 * * *'

jobs:
  retrieve-18n:
    runs-on: ubuntu-latest
    permissions:
      contents: write # pushes the branch
      pull-requests: write # opens or updates the pull request
    steps:
      - name: Checkout repository
        uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - name: Configure git
        run: |
          git config --global user.email "action@github.com"
          git config --global user.name "GitHub Action"
      - name: Retrieve i18n from Transifex and create PR if applies
        uses: c2corg/transifex-pull-request-action@v6
        with:
          transifex_token: ${{ secrets.TRANSIFEX_TOKEN }}
          transifex_organisation: camptocamp-association
          transifex_project: c2corg_ui
          transifex_resource: main
          output: src/translations
          locales: ca, de, en, es, eu, fr, hu, it, ru, sl, zh_CN
          github_token: ${{ secrets.GITHUB_TOKEN }}
          branch: transifex/i18n
```

## Action inputs

Inputs with defaults are **optional**.

| Name                   | Description                                                                                                                                                                                               | Default                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| github_token           | `GITHUB_TOKEN` (`contents: write`, `pull-requests: write`) or a `repo` scoped [Personal Access Token (PAT)](https://docs.github.com/en/github/authenticating-to-github/creating-a-personal-access-token). |                          |
| transifex_token        | Transifex token.                                                                                                                                                                                          |                          |
| transifex_organisation | Transifex organisation.                                                                                                                                                                                   |                          |
| transifex_project      | Transifex project.                                                                                                                                                                                        |                          |
| transifex_resource     |                                                                                                                                                                                                           |                          |
| branch                 | The pull request branch name.                                                                                                                                                                             | `transifex/i18n-updates` |
| base_branch            | The target branch into which the pull request will be merged.                                                                                                                                             | `master`                 |
| output                 | Folder where to output files.                                                                                                                                                                             |                          |
| locales                | A list of locales to fetch, separated by commas.                                                                                                                                                          |                          |
| transform              | `none`, or `po-to-json` to write the translations as JSON (see below).                                                                                                                                    | `none`                   |
| labels                 | A comma separated list of labels to apply to the pull request.                                                                                                                                            | (no label)               |

One will usually run this action on a cron basis (say, every day or week)

### `po-to-json` transform

With `transform: po-to-json`, each file is written as JSON, by language then message:

```json
{
  "fr": {
    "Login": "Se connecter",
    "to": { "period": "à", "$$noContext": "vers" },
    "%{n} day": ["%{n} jour", "%{n} jours"]
  }
}
```

- A message with a context (`msgctxt`) maps its contexts to their translations, `$$noContext` for the one without.
- A plural message (`msgid_plural`) is keyed by its singular `msgid`, and its translation is the array of its forms
  (`msgstr[0]`, `msgstr[1]`...), in the order Transifex gives them for the language. It is left out while one of its
  forms is not translated.
- Untranslated messages, and translations equal to their source, are left out.

## Contributing

### Edit / add GraphQL queries and mutations

`src/generated` folder contains generated type definitions based on queries. Run `npm run graphql` to update.

### Build and test

```sh
npm ci
npm run all   # graphql codegen, lint, build, test, pack
```

`dist/` (the bundle the action runs) and `src/generated/` are committed:
commit them after `npm run all`. The CI checks that they are up to date with
the sources. The tests (`npm test`, `node:test`) cover what runs without
GitHub and Transifex, such as the `po-to-json` transform.

### Release a version

```sh
npm run all
```

Then bump version number in `package.json` and `package-lock.json` using `npm release` command. Push commits.

Keep a major version branch synchronized with updates, e.g. if you publish version `v2.0.3`, then a `v2` branch
should be positioned at the same location.
