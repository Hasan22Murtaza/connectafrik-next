import { getNoIndexMetadata } from '@/lib/seo'
import ChatLayoutClient from './ChatLayoutClient'

export const metadata = getNoIndexMetadata('Messages')

export default function ChatLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <ChatLayoutClient>{children}</ChatLayoutClient>
}
