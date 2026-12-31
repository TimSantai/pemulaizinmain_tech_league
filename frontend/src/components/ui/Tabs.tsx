import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface TabItem {
  label: string
  content: ReactNode
}

interface TabsProps {
  items: TabItem[]
  label: string
  className?: string
}

export function Tabs({ items, label, className }: TabsProps) {
  const id = useId()
  const [activeIndex, setActiveIndex] = useState(0)

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    let nextIndex = activeIndex
    if (event.key === 'ArrowRight') nextIndex = (activeIndex + 1) % items.length
    if (event.key === 'ArrowLeft') {
      nextIndex = (activeIndex - 1 + items.length) % items.length
    }
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = items.length - 1
    if (nextIndex !== activeIndex) {
      event.preventDefault()
      setActiveIndex(nextIndex)
      document.getElementById(`${id}-tab-${nextIndex}`)?.focus()
    }
  }

  return (
    <div className={cn('tabs', className)}>
      <div aria-label={label} className="tabs__list" role="tablist">
        {items.map((item, index) => (
          <button
            aria-controls={`${id}-panel-${index}`}
            aria-selected={activeIndex === index}
            className="tabs__tab"
            id={`${id}-tab-${index}`}
            key={item.label}
            onClick={() => setActiveIndex(index)}
            onKeyDown={handleKeyDown}
            role="tab"
            tabIndex={activeIndex === index ? 0 : -1}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>
      <section
        aria-labelledby={`${id}-tab-${activeIndex}`}
        className="tabs__panel"
        id={`${id}-panel-${activeIndex}`}
        role="tabpanel"
        tabIndex={0}
      >
        {items[activeIndex]?.content}
      </section>
    </div>
  )
}
