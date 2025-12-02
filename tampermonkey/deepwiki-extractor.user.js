// ==UserScript==
// @name         DeepWiki Content Extractor for LLM
// @namespace    http://tampermonkey.net/
// @version      1.0.0
// @description  Extract documentation content for LLM consumption
// @author       Iyari
// @match        *://deepwiki.com/*
// @grant        GM_setClipboard
// @grant        GM_download
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict'

  class ContentExtractor {
    constructor() {
      this.mainContentSelector =
        '.relative.flex-1.overflow-y-auto, [class*="relative"][class*="flex-1"][class*="overflow-y-auto"]'
      this.titleSelector = 'h1[id][data-header="true"], h1[id]'
      this.navSelector =
        'ul.flex-1.flex-shrink-0.space-y-1, ul[class*="flex-1"]'
    }

    extractTitle() {
      const titleElement = document.querySelector(this.titleSelector)
      if (titleElement) {
        return titleElement.textContent.trim()
      }
      return document.title
    }

    extractNavigation() {
      const navContainer = document.querySelector(this.navSelector)
      if (!navContainer) return []

      const links = []
      const linkElements = navContainer.querySelectorAll('a[href]')

      linkElements.forEach((link) => {
        const href = link.getAttribute('href')
        const text = link.textContent.trim()
        const isSelected = link.getAttribute('data-selected') === 'true'
        const paddingLeft = link.parentElement.style.paddingLeft || '0'
        const level = parseInt(paddingLeft) / 12

        if (text && href) {
          links.push({ text, href, level, isSelected })
        }
      })

      return links
    }

    cleanElement(element) {
      const clone = element.cloneNode(true)
      clone
        .querySelectorAll('script, style, noscript')
        .forEach((el) => el.remove())
      clone
        .querySelectorAll('nav, [role="navigation"]')
        .forEach((el) => el.remove())
      clone
        .querySelectorAll('button:not(.prose button)')
        .forEach((el) => el.remove())
      return clone
    }

    htmlToMarkdown(element) {
      let markdown = ''

      const processNode = (node, level = 0) => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent.trim()
          if (text) markdown += text + ' '
          return
        }

        if (node.nodeType !== Node.ELEMENT_NODE) return

        const tag = node.tagName.toLowerCase()

        switch (tag) {
          case 'h1':
            markdown += '\n\n# ' + node.textContent.trim() + '\n\n'
            return
          case 'h2':
            markdown += '\n\n## ' + node.textContent.trim() + '\n\n'
            return
          case 'h3':
            markdown += '\n\n### ' + node.textContent.trim() + '\n\n'
            return
          case 'h4':
            markdown += '\n\n#### ' + node.textContent.trim() + '\n\n'
            return
          case 'h5':
            markdown += '\n\n##### ' + node.textContent.trim() + '\n\n'
            return
          case 'h6':
            markdown += '\n\n###### ' + node.textContent.trim() + '\n\n'
            return
          case 'p':
            node.childNodes.forEach((child) => processNode(child, level))
            markdown += '\n\n'
            return
          case 'br':
            markdown += '\n'
            return
          case 'code':
            if (node.parentElement.tagName.toLowerCase() === 'pre') {
              markdown += '\n```\n' + node.textContent + '\n```\n\n'
            } else {
              markdown += '`' + node.textContent + '`'
            }
            return
          case 'pre':
            if (node.querySelector('code')) {
              const code = node.querySelector('code')
              markdown += '\n```\n' + code.textContent + '\n```\n\n'
            } else {
              markdown += '\n```\n' + node.textContent + '\n```\n\n'
            }
            return
          case 'ul':
          case 'ol':
            node.childNodes.forEach((child) => processNode(child, level))
            markdown += '\n'
            return
          case 'li':
            const prefix =
              node.parentElement.tagName.toLowerCase() === 'ol' ? '1. ' : '- '
            markdown += '\n' + '  '.repeat(level) + prefix
            node.childNodes.forEach((child) => processNode(child, level + 1))
            return
          case 'a':
            const href = node.getAttribute('href')
            const text = node.textContent.trim()
            if (href && text) {
              markdown += `[${text}](${href})`
            } else {
              node.childNodes.forEach((child) => processNode(child, level))
            }
            return
          case 'strong':
          case 'b':
            markdown += '**' + node.textContent.trim() + '**'
            return
          case 'em':
          case 'i':
            markdown += '*' + node.textContent.trim() + '*'
            return
          case 'blockquote':
            const lines = node.textContent.trim().split('\n')
            lines.forEach((line) => {
              if (line.trim()) markdown += '\n> ' + line.trim()
            })
            markdown += '\n\n'
            return
          default:
            node.childNodes.forEach((child) => processNode(child, level))
        }
      }

      processNode(element)
      markdown = markdown.replace(/\n{3,}/g, '\n\n').trim()
      return markdown
    }

    extractContent() {
      const mainContent = document.querySelector(this.mainContentSelector)

      if (!mainContent) {
        console.warn('Main content area not found, falling back to body')
        return this.htmlToMarkdown(this.cleanElement(document.body))
      }

      const cleaned = this.cleanElement(mainContent)
      return this.htmlToMarkdown(cleaned)
    }

    generateDocument(options = {}) {
      const { includeNavigation = true, includeMetadata = true } = options
      let document = ''

      if (includeMetadata) {
        document += `---\nsource: ${
          window.location.href
        }\nextracted: ${new Date().toISOString()}\n---\n\n`
      }

      const title = this.extractTitle()
      document += `# ${title}\n\n`

      if (includeNavigation) {
        const nav = this.extractNavigation()
        if (nav.length > 0) {
          document += `## Navigation\n\n`
          nav.forEach((link) => {
            const indent = '  '.repeat(link.level)
            const marker = link.isSelected ? '**' : ''
            document += `${indent}- ${marker}[${link.text}](${link.href})${marker}\n`
          })
          document += `\n---\n\n`
        }
      }

      document += `## Content\n\n`
      document += this.extractContent()

      return document
    }

    async copyToClipboard(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch (err) {
        if (typeof GM_setClipboard !== 'undefined') {
          GM_setClipboard(text)
          return true
        }
        return false
      }
    }

    downloadAsFile(text, filename = 'extracted-content.md') {
      const blob = new Blob([text], { type: 'text/markdown' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }
  }

  function createUI() {
    const extractor = new ContentExtractor()

    const floatingBtn = document.createElement('div')
    floatingBtn.id = 'deepwiki-extractor-btn'
    floatingBtn.innerHTML = `
            <style>
                #deepwiki-extractor-btn {
                    position: fixed;
                    bottom: 20px;
                    right: 20px;
                    z-index: 999999;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                }
                #deepwiki-extractor-toggle {
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                    border: none;
                    border-radius: 50%;
                    width: 56px;
                    height: 56px;
                    font-size: 24px;
                    cursor: pointer;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                    transition: all 0.3s ease;
                }
                #deepwiki-extractor-toggle:hover {
                    transform: scale(1.1);
                    box-shadow: 0 6px 16px rgba(0,0,0,0.4);
                }
                #deepwiki-extractor-menu {
                    position: absolute;
                    bottom: 70px;
                    right: 0;
                    background: white;
                    border-radius: 12px;
                    box-shadow: 0 8px 24px rgba(0,0,0,0.2);
                    padding: 12px;
                    min-width: 200px;
                    display: none;
                }
                #deepwiki-extractor-menu.show {
                    display: block;
                    animation: slideUp 0.3s ease;
                }
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .deepwiki-menu-btn {
                    display: block;
                    width: 100%;
                    padding: 10px 16px;
                    margin: 4px 0;
                    background: #f7f7f7;
                    border: none;
                    border-radius: 8px;
                    cursor: pointer;
                    font-size: 14px;
                    text-align: left;
                    transition: all 0.2s ease;
                    color: #333;
                }
                .deepwiki-menu-btn:hover {
                    background: #667eea;
                    color: white;
                    transform: translateX(-2px);
                }
                .deepwiki-notification {
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    background: #10b981;
                    color: white;
                    padding: 12px 20px;
                    border-radius: 8px;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.2);
                    z-index: 1000000;
                    animation: slideIn 0.3s ease;
                }
                @keyframes slideIn {
                    from { opacity: 0; transform: translateX(100%); }
                    to { opacity: 1; transform: translateX(0); }
                }
            </style>
            <button id="deepwiki-extractor-toggle" title="Extract Content">📄</button>
            <div id="deepwiki-extractor-menu">
                <button class="deepwiki-menu-btn" id="copy-for-llm">Copy for LLM</button>
                <button class="deepwiki-menu-btn" id="download-md">Download as MD</button>
                <button class="deepwiki-menu-btn" id="copy-content-only">Copy Content Only</button>
            </div>
        `

    document.body.appendChild(floatingBtn)

    const toggleBtn = document.getElementById('deepwiki-extractor-toggle')
    const menu = document.getElementById('deepwiki-extractor-menu')

    toggleBtn.addEventListener('click', () => {
      menu.classList.toggle('show')
    })

    document.addEventListener('click', (e) => {
      if (!floatingBtn.contains(e.target)) {
        menu.classList.remove('show')
      }
    })

    function showNotification(message) {
      const notification = document.createElement('div')
      notification.className = 'deepwiki-notification'
      notification.textContent = message
      document.body.appendChild(notification)
      setTimeout(() => {
        notification.remove()
      }, 3000)
    }

    document
      .getElementById('copy-for-llm')
      .addEventListener('click', async () => {
        const content = extractor.generateDocument()
        const success = await extractor.copyToClipboard(content)
        if (success) {
          showNotification('Copied to clipboard!')
        } else {
          showNotification('Failed to copy')
        }
        menu.classList.remove('show')
      })

    document.getElementById('download-md').addEventListener('click', () => {
      const content = extractor.generateDocument()
      const title = extractor
        .extractTitle()
        .replace(/[^a-z0-9]/gi, '-')
        .toLowerCase()
      extractor.downloadAsFile(content, `${title}.md`)
      showNotification('Download started!')
      menu.classList.remove('show')
    })

    document
      .getElementById('copy-content-only')
      .addEventListener('click', async () => {
        const content = extractor.extractContent()
        const success = await extractor.copyToClipboard(content)
        if (success) {
          showNotification('Content copied!')
        } else {
          showNotification('Failed to copy')
        }
        menu.classList.remove('show')
      })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createUI)
  } else {
    createUI()
  }
})()
