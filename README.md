<p align="center">
  <a href="https://github.com/elide-dev">
    <img src="https://static.elide.dev/assets/org-profile/creative/elide-banner-purple.png" alt="Elide" />
  </a>
</p>

<p align="center">
<b>One runtime and toolchain, combining support for Kotlin, JavaScript, TypeScript, and Python.</b>
<br />
<br />
<i>elide: verb. to omit (a sound or syllable) when speaking. to join together; to merge.</i>
<br />
<br />
</p>

<p align="center">
  <a href="https://elide.dev/discord"><img src="https://img.shields.io/discord/1119121740161884252?b1&logo=discord&logoColor=white&label=Discord" /></a>
  <a href="https://262.ecma-international.org/13.0/"><img src="https://img.shields.io/badge/-ECMA2024-blue.svg?logo=javascript&logoColor=white" /></a>
  <a href="https://typescriptlang.org"><img src="https://img.shields.io/badge/-TypeScript-blue.svg?logo=typescript&logoColor=white" /></a>
  <img alt="Python 3.11.x" src="https://img.shields.io/badge/Python%203.11.x-green?style=flat&logo=python&logoColor=white&color=blue">
  <a href="https://pkl-lang.org"><img src="https://img.shields.io/badge/-Pkl-blue.svg?logo=apple&logoColor=white" /></a>
  <a href="https://kotlinlang.org"><img src="https://img.shields.io/badge/-Kotlin-blue.svg?logo=kotlin&logoColor=white" /></a>
</p>

<p align="center">
  Learn more at <a href="https://elide.dev">elide.dev</a> | <a href="https://docs.elide.dev">Docs, Guides, and Samples</a>
</p>

<hr />

[Releases](https://github.com/elide-dev/elide/releases) are published to this repository.

> [!NOTE]
> Elide has moved to a source-available license. If you want to contribute, just join the [Discord](https://elide.dev/discord) and we can get you started. "Elide Classic," our older code, is still public on the [`v5` branch](https://github.com/elide-dev/elide/tree/v5).

## Coding agent plugins

This repository provides the Elide marketplace for Codex and Claude Code. For Elide 1.7.0,
use the commands below or choose a [versioned release archive](https://github.com/elide-dev/elide/releases).
[Install Elide](https://elide.help/docs/installation) for local project tools and verify `elide --version`
in the environment that starts your agent. Public documentation search works without the CLI.

### Codex

```sh
codex plugin marketplace add elide-dev/elide
codex plugin add elide@elide
```

### Claude Code

```sh
claude plugin install elide --marketplace elide-dev/elide
```

Start a new session in a project and ask the agent to call `project/context` and search the Elide docs.
See [AI plugins](https://elide.help/docs/ai-plugins) for setup, privacy settings and Oh My Pi instructions.
