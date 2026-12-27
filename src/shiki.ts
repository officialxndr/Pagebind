// Only the languages offered in a code block, each fetched when it is first used.
import { createBundledHighlighter } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

const create = createBundledHighlighter({
  langs: {
    bash: () => import('@shikijs/langs/bash'),
    c: () => import('@shikijs/langs/c'),
    cpp: () => import('@shikijs/langs/cpp'),
    csharp: () => import('@shikijs/langs/csharp'),
    css: () => import('@shikijs/langs/css'),
    diff: () => import('@shikijs/langs/diff'),
    docker: () => import('@shikijs/langs/docker'),
    go: () => import('@shikijs/langs/go'),
    html: () => import('@shikijs/langs/html'),
    ini: () => import('@shikijs/langs/ini'),
    java: () => import('@shikijs/langs/java'),
    javascript: () => import('@shikijs/langs/javascript'),
    json: () => import('@shikijs/langs/json'),
    jsx: () => import('@shikijs/langs/jsx'),
    kotlin: () => import('@shikijs/langs/kotlin'),
    lua: () => import('@shikijs/langs/lua'),
    markdown: () => import('@shikijs/langs/markdown'),
    mermaid: () => import('@shikijs/langs/mermaid'),
    nginx: () => import('@shikijs/langs/nginx'),
    php: () => import('@shikijs/langs/php'),
    powershell: () => import('@shikijs/langs/powershell'),
    python: () => import('@shikijs/langs/python'),
    r: () => import('@shikijs/langs/r'),
    ruby: () => import('@shikijs/langs/ruby'),
    rust: () => import('@shikijs/langs/rust'),
    scss: () => import('@shikijs/langs/scss'),
    sql: () => import('@shikijs/langs/sql'),
    swift: () => import('@shikijs/langs/swift'),
    toml: () => import('@shikijs/langs/toml'),
    tsx: () => import('@shikijs/langs/tsx'),
    typescript: () => import('@shikijs/langs/typescript'),
    xml: () => import('@shikijs/langs/xml'),
    yaml: () => import('@shikijs/langs/yaml'),
  },
  themes: { 'github-light': () => import('@shikijs/themes/github-light'), 'github-dark': () => import('@shikijs/themes/github-dark') },
  engine: () => createJavaScriptRegexEngine({ forgiving: true }),
})
export const createHighlighter = () => create({ langs: [], themes: ['github-light', 'github-dark'] }) as Promise<any>
