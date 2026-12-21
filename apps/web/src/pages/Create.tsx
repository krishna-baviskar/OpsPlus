import { incidentSubmission } from '../services/submission'
import { Publish, type Publication } from './GitHubBridge'
import { Pending } from '../components/ui/Kit'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import {
  useSession,
  usePeople,
  useData,
  request,
  type Incident,
} from '../services/workspace'
import { Badge, Alert } from '../components/ui/Kit'
import {
  categories,
  environments,
  incidentLimits,
  priority,
} from '../../../api/src/modules/incidents/contract'
const required = (max: number) => z.string().trim().min(1, 'Required').max(max)
const schema = z.object({
  shortDescription: required(incidentLimits.summary),
  description: required(incidentLimits.description),
  category: z.enum(categories),
  environment: z.enum(environments),
  serviceName: required(incidentLimits.service),
  subcategory: z.string().trim().max(incidentLimits.subcategory),
  assignmentGroup: z
    .string()
    .regex(
      /^[\w.-]{0,64}$/,
      'Use letters, digits, dots, underscores or hyphens.',
    ),
  assignedTo: z.string(),
  impact: z.number().int().min(1).max(3),
  urgency: z.number().int().min(1).max(3),
})
type Fields = z.infer<typeof schema>
export default function Create() {
  const session = useSession(),
    people = usePeople(),
    navigate = useNavigate(),
    cache = useQueryClient()
  const chooseProject = session.organisation && session.project === 'all'
  const projects = useData<
    { slug: string; name: string; archived: boolean; role: string }[]
  >('/projects', !!chooseProject)
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: {
      impact: 2,
      urgency: 2,
      assignmentGroup: '',
      assignedTo: '',
      subcategory: '',
    },
  })
  const [submission] = useState(() => crypto.randomUUID())
  const [publication, approve] = useState<Publication | null>()
  const save = useMutation({
    mutationFn: async (values: Fields) => {
      const payload = {
        githubOptOut: !publication,
        ...(publication && { githubPublication: publication }),
        ...Object.fromEntries(
          Object.entries(values).filter(([, value]) => value !== ''),
        ),
      }
      const pending = await incidentSubmission(
        [session.user.id, session.organisation, session.project],
        payload,
        submission,
      )
      const item = await request<Incident>('/incidents', session, {
        ...payload,
        submission: pending.submission,
      })
      pending.acknowledge()
      return item
    },
    onSuccess: (item) => {
      void cache.invalidateQueries({ queryKey: ['workspace'] })
      session.notify(
        publication
          ? 'Incident created. GitHub publication queued'
          : 'Incident created',
      )
      navigate('/incidents/' + item._id, { replace: true })
    },
  })
  useEffect(() => {
    if (!isDirty || save.isSuccess) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    function guard(e: MouseEvent) {
      if (
        (e.target as Element).closest('a[href]') &&
        !confirm('Discard your unsaved incident?')
      ) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', guard, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', guard, true)
    }
  }, [isDirty, save.isSuccess])
  function field(
    name: keyof Fields,
    label: string,
    options?: readonly string[],
  ) {
    const props = {
      ...register(name, {
        valueAsNumber: name === 'impact' || name === 'urgency',
      }),
      'aria-invalid': !!errors[name],
      'aria-describedby': errors[name] ? name + 'Error' : undefined,
    }
    return (
      <label
        className={
          ['description', 'shortDescription'].includes(name) ? 'wide' : ''
        }
      >
        {label}
        {options ? (
          <select {...props}>
            {options.map((v, i) => (
              <option
                key={v}
                value={['impact', 'urgency'].includes(name) ? i + 1 : v}
              >
                {v}
              </option>
            ))}
          </select>
        ) : name === 'description' ? (
          <textarea rows={3} {...props} />
        ) : (
          <input {...props} />
        )}
        {errors[name] && (
          <span className="invalid" id={name + 'Error'}>
            {errors[name]?.message}
          </span>
        )}
      </label>
    )
  }
  if (chooseProject)
    return (
      <div className="desk">
        <h1>Create incident</h1>
        <section className="panel desk-stack">
          <p>Choose the project responsible for this incident.</p>
          {projects.data
            ?.filter(
              (p) => !p.archived && ['ENGINEER', 'ADMIN'].includes(p.role),
            )
            .map((p) => (
              <button
                key={p.slug}
                onClick={() => navigate('/incidents/new#p=' + p.slug)}
              >
                {p.name}
              </button>
            ))}
        </section>
      </div>
    )
  return (
    <div className="desk incident-compose">
      <div className="desk-head">
        <h1>Create incident</h1>
      </div>
      {session.project === 'all' && (
        <p>
          New incidents go to the default workspace. Select a project to create
          one there.
        </p>
      )}
      <form
        className="incident-layout"
        noValidate
        onSubmit={handleSubmit(async (values) => {
          if (!save.isPending && publication !== null)
            await save.mutateAsync(values).catch(() => undefined)
        })}
      >
        <section className="panel desk-grid">
          <h2 className="wide">Incident information</h2>
          {field('shortDescription', 'Short description')}
          {field('description', 'Detailed description')}
          {field('category', 'Category', schema.shape.category.options)}
          {field('subcategory', 'Subcategory (optional)')}
          {field('serviceName', 'Affected service')}
          {field(
            'environment',
            'Environment',
            schema.shape.environment.options,
          )}
        </section>
        <section className="panel desk-grid">
          <h2 className="wide">
            Impact assessment{' '}
            <Badge value={priority(watch('impact'), watch('urgency'))} />
          </h2>
          {field('impact', 'Impact', ['High', 'Medium', 'Low'])}
          {field('urgency', 'Urgency', ['High', 'Medium', 'Low'])}
          <h2 className="wide">Ownership</h2>
          <label>
            Assigned to
            <select {...register('assignedTo')}>
              <option value="">Unassigned</option>
              {people.data
                ?.filter(
                  (p) =>
                    session.user.role === 'ADMIN' || p.id === session.user.id,
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          {session.user.role === 'ADMIN' &&
            field('assignmentGroup', 'Assignment group (optional)')}
          <Publish
            slug={
              session.project && session.project !== 'all'
                ? session.project
                : 'default'
            }
            title={watch('shortDescription') || ''}
            level={priority(watch('impact'), watch('urgency'))}
            change={approve}
          />
        </section>
        {people.error && <Alert error={people.error} retry={people.refetch} />}
        {save.error && <Alert error={save.error} />}
        <div className="desk-actions incident-actions">
          <button
            className="primary"
            disabled={isSubmitting || save.isPending || publication === null}
          >
            <Pending
              busy={isSubmitting || save.isPending}
              label="Creating incident…"
            >
              Create incident
            </Pending>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isDirty || confirm('Discard your unsaved incident?'))
                navigate('/incidents')
            }}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
