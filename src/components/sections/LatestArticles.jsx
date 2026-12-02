import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { blog } from '../../data/blogData.js'
import Button from '../ui/Button.jsx'

/** The newest articles, so the homepage links to them. Cards on the blog page carry images; this list stays short. */
export default function LatestArticles({ count = 3 }) {
  const posts = blog.posts.slice(0, count)
  return (
    <section aria-labelledby="latest-articles" className="section">
      <div className="container-page">
        <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-primary">From the blog</p>
        <h2 id="latest-articles" className="heading-section mt-3 text-balance text-3xl lg:text-4xl">Guides for choosing and planning software</h2>
        <ul className="mt-8 divide-y divide-edge border-y border-edge">
          {posts.map((post) => (
            <li key={post.path}>
              <Link to={post.path} className="group flex items-start justify-between gap-4 py-5">
                <span className="min-w-0">
                  <span className="block font-semibold text-heading transition-colors group-hover:text-primary">{post.title}</span>
                  <span className="mt-1.5 block text-sm leading-6">{post.summary}</span>
                </span>
                <ArrowRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-primary" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6">
          <Button to="/blog" variant="secondary" arrow>All articles</Button>
        </div>
      </div>
    </section>
  )
}
