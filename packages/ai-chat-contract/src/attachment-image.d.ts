export type AttachmentImageMarkdownNode =
  | string
  | [string, Record<string, unknown>, ...AttachmentImageMarkdownNode[]]

export function hasAiChatAttachmentImage(content: string): Promise<boolean>

export function resolveAiChatAttachmentImageNodes<T extends AttachmentImageMarkdownNode>(
  nodes: T[],
  imageSource?: string | null
): T[]

export function resolveAiChatImageMarkdown(
  content: string,
  imageSource?: string | null
): Promise<string>
