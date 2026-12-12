/** PagerDuty Architect MCP server on stdio. The same tools are served over HTTP at /mcp by the app. */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createServer } from './tools'

await createServer().connect(new StdioServerTransport())
