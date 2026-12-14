import { Link } from 'react-router'
import { ChromeText } from '../components/ui/ChromeText'

export default function NotFoundPage() {
  return (
    <section className="mirror-grid flex min-h-[60dvh] flex-col items-center justify-center px-5 py-20 text-center">
      <ChromeText as="h1" className="text-6xl sm:text-8xl">Lost the beat?</ChromeText>
      <p className="mt-6 font-medium">This page isn't on the dance floor.</p>
      <Link to="/" className="btn-primary mt-8">
        Back to the party
      </Link>
    </section>
  )
}
