import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { articles } from '../../data/contentRoutes.js'
import { relatedReading } from '../../data/relatedReading.js'

/** A short list of blog articles that fit this page. Renders nothing for pages without any. */
export default function RelatedReading({ path }) {
  const items = (relatedReading[path] ?? []).map((target) => articles.find((article) => article.path === target)).filter(Boolean)
  if (!items.length) return null
  return (
    <section aria-labelledby="related-reading" className="py-10 lg:py-12">
      <div className="container-page">
        <h2 id="related-reading" className="heading-section text-xl">Related reading</h2>
        <ul className="mt-4 divide-y divide-edge border-y border-edge">
          {items.map((article) => (
            <li key={article.path}>
              <Link to={article.path} className="group flex items-center justify-between gap-4 py-4 font-semibold text-heading transition-colors hover:text-primary">
                <span>{article.title}</span>
                <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
