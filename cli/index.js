#!/usr/bin/env node

import { chromium } from 'playwright';
import { program } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import fs from 'fs/promises';
import path from 'path';
import { extractPageContent } from './extractor.js';

program
    .name('deepwiki-extractor')
    .description('Extract entire documentation sites to markdown')
    .version('1.0.0')
    .argument('<url>', 'Starting URL of the documentation')
    .option('-o, --output <file>', 'Output file path', 'documentation.md')
    .option('-s, --single', 'Extract only the single page (no navigation crawling)')
    .option('--max-pages <number>', 'Maximum number of pages to extract', '100')
    .option('--base-url <url>', 'Base URL for resolving relative links')
    .option('--headless', 'Run in headless mode', true)
    .option('--no-headless', 'Run with visible browser')
    .parse();

const options = program.opts();
const startUrl = program.args[0];

async function extractSinglePage(page, url) {
    const spinner = ora(`Navegando a ${url}`).start();

    try {
        await page.goto(url, { waitUntil: 'networkidle' });
        spinner.succeed(`Página cargada: ${url}`);

        const extractSpinner = ora('Extrayendo contenido...').start();
        const data = await page.evaluate(extractPageContent);
        extractSpinner.succeed('Contenido extraído');

        return data;
    } catch (error) {
        spinner.fail(`Error al cargar ${url}`);
        throw error;
    }
}

async function extractAllPages(page, startUrl, baseUrl, maxPages) {
    const visited = new Set();
    const toVisit = [startUrl];
    const pages = [];

    console.log(chalk.blue('\nStarting extraction...\n'));

    const firstPageData = await extractSinglePage(page, startUrl);
    pages.push(firstPageData);
    visited.add(startUrl);

    const navUrls = firstPageData.navigation
        .map(link => {
            let href = link.href;
            if (href.startsWith('/')) {
                const base = baseUrl || new URL(startUrl).origin;
                href = base + href;
            } else if (!href.startsWith('http')) {
                href = new URL(href, startUrl).href;
            }
            return href;
        })
        .filter(url => !visited.has(url));

    toVisit.push(...navUrls);

    console.log(chalk.cyan(`\nFound ${navUrls.length} pages in navigation\n`));

    let count = 1;
    while (toVisit.length > 0 && count < maxPages) {
        const url = toVisit.shift();

        if (visited.has(url)) continue;

        try {
            const data = await extractSinglePage(page, url);
            pages.push(data);
            visited.add(url);
            count++;

            console.log(chalk.green(`✓ [${count}/${Math.min(navUrls.length + 1, maxPages)}] ${data.title}`));
        } catch (error) {
            console.log(chalk.red(`✗ Error en ${url}: ${error.message}`));
        }
    }

    return pages;
}

function generateMarkdown(pages, isSingle = false) {
    let markdown = '';

    markdown += `# Documentation Export\n\n`;
    markdown += `> Extracted on ${new Date().toISOString()}\n`;
    markdown += `> Total pages: ${pages.length}\n\n`;
    markdown += `---\n\n`;

    if (!isSingle && pages.length > 1) {
        markdown += `## Table of Contents\n\n`;
        pages.forEach((page, index) => {
            markdown += `${index + 1}. [${page.title}](#page-${index + 1})\n`;
        });
        markdown += `\n---\n\n`;
    }

    pages.forEach((page, index) => {
        if (!isSingle && pages.length > 1) {
            markdown += `<a name="page-${index + 1}"></a>\n\n`;
            markdown += `# Page ${index + 1}: ${page.title}\n\n`;
            markdown += `**Source:** ${page.url}\n\n`;
        } else {
            markdown += `# ${page.title}\n\n`;
            markdown += `**Source:** ${page.url}\n\n`;
        }

        if ((index === 0 || isSingle) && page.navigation.length > 0) {
            markdown += `## Navigation\n\n`;
            page.navigation.forEach(link => {
                const indent = '  '.repeat(link.level);
                const marker = link.isSelected ? '**' : '';
                markdown += `${indent}- ${marker}[${link.text}](${link.href})${marker}\n`;
            });
            markdown += `\n`;
        }

        markdown += `## Content\n\n`;
        markdown += page.content;
        markdown += `\n\n---\n\n`;
    });

    return markdown;
}

async function main() {
    const browser = await chromium.launch({
        headless: options.headless
    });

    const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
    });

    const page = await context.newPage();

    try {
        let pages;

        if (options.single) {
            console.log(chalk.blue('\n📄 Extracting single page...\n'));
            const data = await extractSinglePage(page, startUrl);
            pages = [data];
        } else {
            pages = await extractAllPages(
                page,
                startUrl,
                options.baseUrl,
                parseInt(options.maxPages)
            );
        }

        const spinner = ora('Generating markdown file...').start();
        const markdown = generateMarkdown(pages, options.single);

        await fs.writeFile(options.output, markdown, 'utf-8');
        spinner.succeed(`Markdown file generated: ${options.output}`);

        console.log(chalk.green('\nExtraction completed!\n'));
        console.log(chalk.cyan('Statistics:'));
        console.log(`   • Pages extracted: ${pages.length}`);
        console.log(`   • File size: ${(markdown.length / 1024).toFixed(2)} KB`);
        console.log(`   • Total words: ${markdown.split(/\s+/).length.toLocaleString()}`);
        console.log(`   • File: ${path.resolve(options.output)}\n`);

    } catch (error) {
        console.error(chalk.red('\n❌ Error:'), error.message);
        process.exit(1);
    } finally {
        await browser.close();
    }
}

main();
