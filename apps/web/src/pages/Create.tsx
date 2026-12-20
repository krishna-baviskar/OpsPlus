import { Pending } from '../components/ui/Kit'
import { useEffect } from 'react'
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
  const save = useMutation({
    mutationFn: (values: Fields) =>
      request<Incident>(
        '/incidents',
        session,
        Object.fromEntries(
          Object.entries(values).filter(([, value]) => value !== ''),
        ),
      ),
    onSuccess: (item) => {
      void cache.invalidateQueries({ queryKey: ['workspace'] })
      session.notify('Incident created')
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
          <textarea rows={5} {...props} />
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
      <section className="panel projects">
        <h1>Create incident</h1>
        <p>Choose the project responsible for this incident.</p>
        {projects.data
          ?.filter((p) => !p.archived && ['ENGINEER', 'ADMIN'].includes(p.role))
          .map((p) => (
            <button
              key={p.slug}
              onClick={() => navigate('/incidents/new#p=' + p.slug)}
            >
              {p.name}
            </button>
          ))}
      </section>
    )
  return (
    <>
      <h1>Create incident</h1>
      {session.project === 'all' && (
        <p>
          New incidents go to the default workspace. Select a project to create
          one there.
        </p>
      )}
      <form
        className="panel fields"
        noValidate
        onSubmit={handleSubmit(async (values) => {
          if (!save.isPending)
            await save.mutateAsync(values).catch(() => undefined)
        })}
      >
        <h2 className="wide">Incident information</h2>
        {field('shortDescription', 'Short description')}
        {field('description', 'Detailed description')}
        {field('category', 'Category', schema.shape.category.options)}
        {field('subcategory', 'Subcategory (optional)')}
        {field('serviceName', 'Affected service')}
        {field('environment', 'Environment', schema.shape.environment.options)}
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
        {people.error && <Alert error={people.error} retry={people.refetch} />}
        {save.error && <Alert error={save.error} />}
        <div className="wide actions">
          <button className="primary" disabled={isSubmitting || save.isPending}>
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
    </>
  )
}
