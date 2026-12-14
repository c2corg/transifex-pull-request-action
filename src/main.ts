import * as core from '@actions/core';
import { exec } from '@actions/exec';
import * as github from '@actions/github';
import { writeFileSync } from 'fs';
import { join as path } from 'path';
import { poToJson } from './po-to-json.js';

const transifexToken = core.getInput('transifex_token');
const transifexOrganisation = core.getInput('transifex_organisation');
const transifexProject = core.getInput('transifex_project');
const transifexResource = core.getInput('transifex_resource');
const outputFolder = core.getInput('output').endsWith('/') ? core.getInput('output') : core.getInput('output') + '/';
const locales = core
  .getInput('locales')
  .split(',')
  .map((locale) => locale.trim())
  .filter((locale) => !!locale);
const githubToken = core.getInput('github_token');
const repositoryOwner = github.context.repo.owner;
const repositoryName = github.context.repo.repo;
const branch = core.getInput('branch') || 'transifex/i18n-updates';
const baseBranch = core.getInput('base_branch') || 'master';
const labels = (core.getInput('labels') || '')
  .split(',')
  .map((label) => label.trim())
  .filter((label) => !!label);
const transform = core.getInput('transform') || 'none';

const octokit = github.getOctokit(githubToken);

const sleep = (ms: number): Promise<unknown> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const fetchTranslation = async (lang: string): Promise<string> => {
  const headers = {
    'Content-Type': 'application/vnd.api+json',
    Authorization: `Bearer ${transifexToken}`,
  };

  const raw = JSON.stringify({
    data: {
      type: 'resource_translations_async_downloads',
      attributes: {
        content_encoding: 'text',
        file_type: 'default',
        mode: 'default',
        pseudo: false,
      },
      relationships: {
        resource: {
          data: {
            type: 'resources',
            id: `o:${transifexOrganisation}:p:${transifexProject}:r:${transifexResource}`,
          },
        },
        language: {
          data: {
            type: 'languages',
            id: `l:${lang}`,
          },
        },
      },
    },
  });

  let response = await fetch('https://rest.api.transifex.com/resource_translations_async_downloads', {
    method: 'POST',
    headers,
    body: raw,
    redirect: 'follow',
  });
  const downloadStatusUrl = response.headers.get('Content-Location');
  if (!downloadStatusUrl) {
    throw new Error(
      `Unable to retrieve translation file for ${lang} (unable to request file download action) [${response.status}]`,
    );
  }

  let attempts = 0;
  do {
    await sleep(1000);
    response = await fetch(downloadStatusUrl, {
      method: 'GET',
      headers,
      redirect: 'manual',
    });
  } while (response.status !== 303 && ++attempts < 10);

  const downloadUrl = response.headers.get('location');
  if (!downloadUrl) {
    throw new Error(
      `Unable to retrieve translation file for ${lang} (unable to retrieve file download location) [${response.status}]`,
    );
  }
  response = await fetch(downloadUrl);
  return response.text();
};

async function run(): Promise<void> {
  try {
    // check if there is a branch and a pull request matching already existing for translations
    const repo = { owner: repositoryOwner, repo: repositoryName };
    let transifexBranchExists = await octokit.rest.repos.getBranch({ ...repo, branch }).then(
      () => true,
      (error: unknown) => {
        if ((error as { status?: number }).status === 404) {
          return false;
        }
        throw error;
      },
    );
    let transifexPR: number | undefined = undefined;
    if (transifexBranchExists) {
      const { data: pullRequests } = await octokit.rest.pulls.list({
        ...repo,
        head: `${repositoryOwner}:${branch}`,
        state: 'open',
        per_page: 1,
      });
      transifexPR = pullRequests[0]?.number;
    }
    if (transifexBranchExists && !transifexPR) {
      // delete branch first, it should have been done anyway when previous PR was merged
      core.info(`Branch ${branch} already exists but no PR associated, delete it first`);
      await octokit.rest.git.deleteRef({ ...repo, ref: `heads/${branch}` });
      transifexBranchExists = false;
    }

    // keep track of current branch
    let currentBranch = '';
    await exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      listeners: {
        stdout: (data: Buffer): void => {
          currentBranch += data.toString().trim();
        },
      },
    });

    if (transifexBranchExists) {
      core.info(`Checkout branch ${branch}`);
      await exec('git', ['fetch']);
      await exec('git', ['checkout', branch]);
      await exec('git', ['rebase', `origin/${baseBranch}`]);
    } else {
      core.info(`Create new branch ${branch}`);
      await exec('git', ['checkout', '-b', branch]);
    }

    // retrieve gettext files from transifex and transform them to appropriate JSON files.
    core.info('Retrieve translations from Transifex');
    for (const lang of locales) {
      core.info(`  > ${lang}`);
      const translationBody = await fetchTranslation(lang);

      let content: string = translationBody;
      switch (transform) {
        case 'po-to-json':
          content = poToJson(content, lang) + '\n';
          break;
        case 'none':
        default:
        // nothing to do
      }

      writeFileSync(`${outputFolder}${lang}.json`, content);
    }

    core.info('Check whether new files bring modifications to the current branch');
    let gitStatus = '';
    await exec('git', ['config', 'color.status', 'false']);
    await exec('git', ['status', '-s'], {
      listeners: {
        stdout: (data: Buffer): void => {
          gitStatus += data.toString().trim();
        },
      },
    });
    if (!gitStatus.trim()) {
      core.info('No changes. Exiting');
      return;
    }

    core.info(`Add files and commit on ${baseBranch}`);
    await exec('git', ['add', '.']);
    await exec('git', ['commit', '-a', '-m', 'Update translations from transifex']);

    // setup credentials
    await exec('bash', [path(import.meta.dirname, 'setup-credentials.sh')]);

    core.info('Push branch to origin');
    if (transifexBranchExists) {
      await exec('git', ['push', '--force']);
    } else {
      await exec('git', ['push', '--set-upstream', 'origin', branch]);
    }

    // create PR if not exists, update otherwise
    const title = 'i18n: import translations from Transifex 🎓';
    const body = 'Translations have been updated on Transifex. Review changes, merge this PR and have a 🍺.';
    let prNumber: number;
    if (!transifexPR) {
      core.info(`Creating new PR for branch ${branch}`);
      const { data: pullRequest } = await octokit.rest.pulls.create({
        ...repo,
        title,
        body,
        base: baseBranch,
        head: branch,
      });
      prNumber = pullRequest.number;
    } else {
      core.info('PR already exists, updating');
      await octokit.rest.pulls.update({ ...repo, pull_number: transifexPR, title, body });
      prNumber = transifexPR;
    }

    // apply labels (if matching label found, do not attempt to create missing label)
    const repositoryLabels = await octokit.paginate(octokit.rest.issues.listLabelsForRepo, { ...repo, per_page: 100 });
    const existingLabels = repositoryLabels.map((label) => label.name).filter((name) => labels.includes(name));
    if (existingLabels.length) {
      await octokit.rest.issues.addLabels({ ...repo, issue_number: prNumber, labels: existingLabels });
    }

    // go back to previous branch
    await exec('git', ['checkout', currentBranch]);
  } catch (error) {
    if (error instanceof Error) {
      core.setFailed(error.message);
    }
  }
}

run();
