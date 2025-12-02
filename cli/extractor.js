/**
 * Content Extractor for Browser Context
 * This runs in the browser page context via Playwright
 */

export function extractPageContent() {
    const mainContentSelector = '.relative.flex-1.overflow-y-auto, [class*="relative"][class*="flex-1"][class*="overflow-y-auto"]';
    const titleSelector = 'h1[id][data-header="true"], h1[id]';
    const navSelector = 'ul.flex-1.flex-shrink-0.space-y-1, ul[class*="flex-1"]';

    function extractTitle() {
        const titleElement = document.querySelector(titleSelector);
        if (titleElement) {
            return titleElement.textContent.trim();
        }
        return document.title || 'Untitled';
    }

    function extractNavigation() {
        const navContainer = document.querySelector(navSelector);
        if (!navContainer) return [];

        const links = [];
        const linkElements = navContainer.querySelectorAll('a[href]');

        linkElements.forEach(link => {
            const href = link.getAttribute('href');
            const text = link.textContent.trim();
            const isSelected = link.getAttribute('data-selected') === 'true';
            const paddingLeft = link.parentElement.style.paddingLeft || '0';
            const level = parseInt(paddingLeft) / 12;

            if (text && href) {
                links.push({ text, href, level, isSelected });
            }
        });

        return links;
    }

    function cleanElement(element) {
        const clone = element.cloneNode(true);
        clone.querySelectorAll('script, style, noscript').forEach(el => el.remove());
        clone.querySelectorAll('nav, [role="navigation"]').forEach(el => el.remove());
        clone.querySelectorAll('button:not(.prose button)').forEach(el => el.remove());
        return clone;
    }

    function htmlToMarkdown(element) {
        let markdown = '';

        const processNode = (node, level = 0) => {
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent.trim();
                if (text) markdown += text + ' ';
                return;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const tag = node.tagName.toLowerCase();

            switch (tag) {
                case 'h1': markdown += '\n\n# ' + node.textContent.trim() + '\n\n'; return;
                case 'h2': markdown += '\n\n## ' + node.textContent.trim() + '\n\n'; return;
                case 'h3': markdown += '\n\n### ' + node.textContent.trim() + '\n\n'; return;
                case 'h4': markdown += '\n\n#### ' + node.textContent.trim() + '\n\n'; return;
                case 'h5': markdown += '\n\n##### ' + node.textContent.trim() + '\n\n'; return;
                case 'h6': markdown += '\n\n###### ' + node.textContent.trim() + '\n\n'; return;
                case 'p':
                    node.childNodes.forEach(child => processNode(child, level));
                    markdown += '\n\n';
                    return;
                case 'br': markdown += '\n'; return;
                case 'code':
                    if (node.parentElement.tagName.toLowerCase() === 'pre') {
                        markdown += '\n```\n' + node.textContent + '\n```\n\n';
                    } else {
                        markdown += '`' + node.textContent + '`';
                    }
                    return;
                case 'pre':
                    if (node.querySelector('code')) {
                        const code = node.querySelector('code');
                        markdown += '\n```\n' + code.textContent + '\n```\n\n';
                    } else {
                        markdown += '\n```\n' + node.textContent + '\n```\n\n';
                    }
                    return;
                case 'ul':
                case 'ol':
                    node.childNodes.forEach(child => processNode(child, level));
                    markdown += '\n';
                    return;
                case 'li':
                    const prefix = node.parentElement.tagName.toLowerCase() === 'ol' ? '1. ' : '- ';
                    markdown += '\n' + '  '.repeat(level) + prefix;
                    node.childNodes.forEach(child => processNode(child, level + 1));
                    return;
                case 'a':
                    const href = node.getAttribute('href');
                    const text = node.textContent.trim();
                    if (href && text) {
                        markdown += `[${text}](${href})`;
                    } else {
                        node.childNodes.forEach(child => processNode(child, level));
                    }
                    return;
                case 'strong':
                case 'b': markdown += '**' + node.textContent.trim() + '**'; return;
                case 'em':
                case 'i': markdown += '*' + node.textContent.trim() + '*'; return;
                case 'blockquote':
                    const lines = node.textContent.trim().split('\n');
                    lines.forEach(line => {
                        if (line.trim()) markdown += '\n> ' + line.trim();
                    });
                    markdown += '\n\n';
                    return;
                default:
                    node.childNodes.forEach(child => processNode(child, level));
            }
        };

        processNode(element);
        markdown = markdown.replace(/\n{3,}/g, '\n\n').trim();
        return markdown;
    }

    function extractContent() {
        const mainContent = document.querySelector(mainContentSelector);

        if (!mainContent) {
            console.warn('Main content area not found, falling back to body');
            return htmlToMarkdown(cleanElement(document.body));
        }

        const cleaned = cleanElement(mainContent);
        return htmlToMarkdown(cleaned);
    }

    return {
        url: window.location.href,
        title: extractTitle(),
        navigation: extractNavigation(),
        content: extractContent()
    };
}
