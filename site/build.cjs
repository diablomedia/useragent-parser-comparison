const { createHash } = require('node:crypto');
const { cp, readFile, writeFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { build } = require('esbuild');
const { compile } = require('svelte/compiler');

const site = __dirname;

function svelte(generate) {
    return {
        name: 'svelte',
        setup(builder) {
            builder.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
                const source = await readFile(path, 'utf8');
                const compiled = compile(source, {
                    filename: path,
                    generate,
                });
                return {
                    contents: compiled.js.code,
                    warnings: compiled.warnings.map((warning) => ({
                        text: `${warning.filename}: ${warning.message}`,
                    })),
                };
            });
        },
    };
}

function bundle(entry, generate, platform, format) {
    return build({
        entryPoints: [join(site, entry)],
        bundle: true,
        write: false,
        minify: platform === 'browser',
        platform,
        format,
        plugins: [svelte(generate)],
    }).then((result) => result.outputFiles[0].text);
}

function assetName(name, extension, contents) {
    const hash = createHash('sha256')
        .update(contents)
        .digest('hex')
        .slice(0, 12);
    return `${name}.${hash}.${extension}`;
}

async function main(output) {
    const [data, template, css, server, client] = await Promise.all([
        readFile(join(output, 'data.json'), 'utf8'),
        readFile(join(site, 'index.html'), 'utf8'),
        readFile(join(site, 'style.css'), 'utf8'),
        bundle('server.js', 'server', 'node', 'esm'),
        bundle('client.js', 'client', 'browser', 'esm'),
    ]);
    const { renderDashboard } = await import(
        `data:text/javascript;base64,${Buffer.from(server).toString('base64')}`
    );
    const html = renderDashboard(JSON.parse(data));
    const stylesheet = assetName('style', 'css', css);
    const bundleName = assetName('dashboard', 'js', client);
    // The HTML parser treats a script end tag as markup even in JSON scripts.
    const json = data.replace(/</g, '\\u003c');
    const page = template
        .replace('__STYLESHEET__', stylesheet)
        .replace('__CLIENT__', bundleName)
        .replace('<!-- dashboard data -->', () => json)
        .replace('<!-- dashboard -->', () => html);
    await Promise.all([
        writeFile(join(output, stylesheet), css),
        writeFile(join(output, bundleName), client),
        writeFile(join(output, 'index.html'), page),
        cp(join(site, 'assets'), join(output, 'assets'), { recursive: true }),
    ]);
}

main(resolve(process.argv[2] || 'dist')).catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
