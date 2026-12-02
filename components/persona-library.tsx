'use client'

import { Copy, Lock, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, FieldGroup, FieldLabel, FieldDescription } from '@/components/ui/field'
import { cn } from '@/lib/utils'
import type { Persona } from '@/lib/types'

type Props = {
  personas: Persona[]
  activeId: string
  onSelect: (id: string) => void
  onPatch: (id: string, patch: Partial<Persona>) => void
  onCreate: () => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}

export function PersonaLibrary({
  personas,
  activeId,
  onSelect,
  onPatch,
  onCreate,
  onDuplicate,
  onDelete,
}: Props) {
  const active = personas.find((p) => p.id === activeId) ?? personas[0]
  if (!active) return null

  return (
    <div className="flex flex-col gap-4">
      {/* Library list */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-[11px] tracking-widest uppercase">
            预设库
          </h3>
          <Button variant="ghost" size="sm" onClick={onCreate}>
            <Plus data-icon="inline-start" />
            新建
          </Button>
        </div>

        <ul className="flex flex-col gap-1">
          {personas.map((p) => {
            const selected = p.id === active.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onSelect(p.id)}
                  aria-current={selected}
                  className={cn(
                    'hover:bg-accent flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors',
                    selected && 'bg-accent',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      selected ? 'bg-primary' : 'bg-muted-foreground/30',
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {p.name || '未命名'}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {p.tagline || '无描述'}
                    </span>
                  </span>
                  {p.builtIn && (
                    <Lock className="text-muted-foreground size-3 shrink-0" />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Editor for the selected persona */}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="persona-name">名字</FieldLabel>
          <Input
            id="persona-name"
            value={active.name}
            disabled={active.builtIn}
            onChange={(e) => onPatch(active.id, { name: e.target.value })}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="persona-tagline">一句话描述</FieldLabel>
          <Input
            id="persona-tagline"
            value={active.tagline}
            disabled={active.builtIn}
            onChange={(e) => onPatch(active.id, { tagline: e.target.value })}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="persona-prompt">角色提示词</FieldLabel>
          <Textarea
            id="persona-prompt"
            value={active.prompt}
            disabled={active.builtIn}
            onChange={(e) => onPatch(active.id, { prompt: e.target.value })}
            rows={12}
            className="resize-y font-mono text-xs leading-relaxed"
          />
          <FieldDescription>
            {active.builtIn
              ? '内置预设是只读的。点下面的「复制一份」就能自由改。'
              : '描述这个角色是谁、怎么说话、优先关注什么。格式规则（简短、不自称 AI、无变化时静默）已自动附加，不用重复写。'}
          </FieldDescription>
        </Field>
      </FieldGroup>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => onDuplicate(active.id)}>
          <Copy data-icon="inline-start" />
          复制一份
        </Button>
        {!active.builtIn && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(active.id)}
            className="text-destructive"
          >
            <Trash2 data-icon="inline-start" />
            删除
          </Button>
        )}
      </div>
    </div>
  )
}
