// One SDK run in an isolated process. Only the parent handles HTTP and the shared secret.
import { CodebuffClient } from '@codebuff/sdk'

async function run({ apiKey, model, system, messages }) {
  const agent = {
    id: 'anything-assistant',
    displayName: 'Anything AI',
    model,
    systemPrompt: system + '\nRespond to the final user message in the supplied JSON conversation. Use earlier messages as context only.',
    toolNames: [],
    spawnableAgents: [],
    mcpServers: {},
    outputMode: 'last_message',
  }
  const client = new CodebuffClient({
    apiKey,
    // Omitting cwd keeps SDK git discovery off. The process itself has an empty cwd.
    projectFiles: {},
    knowledgeFiles: {},
    customToolDefinitions: [],
    fileFilter: () => ({ status: 'blocked' }),
    maxAgentSteps: 1,
  })
  const { output } = await client.run({
    agent: agent.id,
    agentDefinitions: [agent],
    prompt: JSON.stringify(messages),
    signal: AbortSignal.timeout(35000),
  })
  if (output?.type !== 'lastMessage') throw Error('No answer')
  const reply = output.value
    .filter(message => message.role === 'assistant')
    .flatMap(message => message.content)
    .filter(part => part?.type === 'text' && typeof part.text === 'string')
    .map(part => part.text)
    .join('').trim()
  if (!reply || reply.length > 24000) throw Error('Invalid answer')
  return { reply, model }
}

process.once('message', async input => {
  try {
    process.send(await run(input), () => process.exit(0))
  } catch {
    // Never relay SDK exceptions. They can contain prompts or credential details.
    process.exit(1)
  }
})
