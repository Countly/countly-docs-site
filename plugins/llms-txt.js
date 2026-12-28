// Writes llms.txt (https://llmstxt.org) into the built site: what the API is, how to
// authenticate, and every page of the default version, grouped as in the sidebar.
// Titles, groups and addresses come from the docs plugin, so a docs change needs no
// change here.
const fs = require('fs');
const path = require('path');

const DOCS_PLUGIN = 'docusaurus-plugin-content-docs';

/** Returns the endpoint a doc describes ("/i/alert/delete"), or '' for a page about no single endpoint. */
function endpointOf(source) {
  const section = source.split(/^## Endpoint\s*$/m)[1];
  const block = section && section.split(/^## /m)[0].match(/```\w*\n([\s\S]*?)```/);
  return block ? block[1].trim().split('\n')[0].trim() : '';
}

/** Lists the doc ids under a sidebar item in the order the sidebar shows them. */
function docIds(item) {
  if (item.type === 'doc' || item.type === 'ref') {
    return [item.id];
  }
  if (item.type !== 'category') {
    return [];
  }
  const own = item.link && item.link.type === 'doc' ? [item.link.id] : [];
  return [...own, ...item.items.flatMap(docIds)];
}

/** Builds the text of llms.txt from the loaded docs versions. */
function render({versions, siteDir, siteUrl, editUrl}) {
  const current = versions.find(v => v.isLast);
  const older = versions.filter(v => !v.isLast);
  const byId = new Map(current.docs.map(d => [d.id, d]));
  const link = id => {
    const doc = byId.get(id);
    const file = path.join(siteDir, doc.source.replace(/^@site\//, ''));
    const endpoint = endpointOf(fs.readFileSync(file, 'utf8'));
    const title = doc.title.replace(/\[/g, '(').replace(/\]/g, ')');
    // The built site has no trailing slashes (trailingSlash: false), but the docs plugin's permalinks do.
    const url = siteUrl + doc.permalink.replace(/\/$/, '');
    return `- [${title}](${url})${endpoint && endpoint !== title ? `: \`${endpoint}\`` : ''}`;
  };

  const items = Object.values(current.sidebars).flat();
  const start = items.filter(item => item.type === 'doc').map(item => link(item.id));
  const groups = items.filter(item => item.type === 'category').map(group => {
    const parts = group.items.map(sub => ({label: sub.label ?? byId.get(sub.id).title, ids: docIds(sub)}));
    const lists = parts.filter(p => p.ids.length).map(p => `### ${p.label}\n\n${p.ids.map(link).join('\n')}`);
    return `## ${group.label}\n\n${lists.join('\n\n')}`;
  });

  return [
    '# Countly API',
    `> Reference for the HTTP API of a Countly server, version ${current.label}: every endpoint of the core platform and its plugins, with parameters, permissions and example responses. Ⓔ marks features that need a Countly Enterprise license.`,
    [
      '- Every Countly customer runs their own server, so there is no shared API address: put the address of that server before each path.',
      '- `app_key` identifies an app when it sends data (`/i`). It is the key an SDK uses, and it is safe inside an app because it cannot read analytics.',
      '- `api_key` acts as a dashboard user and can read and change data. Keep it on a server, never in an app or a web page. An auth token (`auth_token` parameter or `countly-token` header) does the same with a limited scope and lifetime.',
      `- To send data from an app, use a Countly SDK rather than calling \`/i\` by hand: https://support.countly.com, listed for AI systems at https://countly.com/llms-docs.txt.`,
      `- Each page's Markdown source is in the public repository, at the same path under ${editUrl.replace('github.com', 'raw.githubusercontent.com').replace('/blob/', '/')}docs/ (a section's first page is its index.md).`,
      older.length ? `- Older versions have the same pages under their own prefix: ${older.map(v => `${v.label} at ${siteUrl}${v.path}/api`).join(', ')}.` : '',
    ].filter(Boolean).join('\n'),
    `## Start here\n\n${start.join('\n')}`,
    ...groups,
  ].join('\n\n') + '\n';
}

/** Docusaurus plugin: collects the docs once they are loaded and writes llms.txt after the build. */
module.exports = function llmsTxtPlugin(context, options) {
  let versions;
  return {
    name: 'llms-txt',
    async allContentLoaded({allContent}) {
      versions = allContent[DOCS_PLUGIN].default.loadedVersions;
    },
    async postBuild({outDir}) {
      const text = render({
        versions,
        siteDir: context.siteDir,
        siteUrl: context.siteConfig.url,
        editUrl: options.editUrl,
      });
      fs.writeFileSync(path.join(outDir, 'llms.txt'), text);
    },
  };
};
