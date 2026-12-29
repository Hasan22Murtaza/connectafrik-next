import type { Metadata } from 'next'
import GetTheAppView from '@/features/app/components/GetTheAppView'

export const metadata: Metadata = {
  title: 'Get the app',
  description: 'Download the CribsTalk Android app from Google Play.',
}

export default function GetTheAppPage() {
  return <GetTheAppView />
}
