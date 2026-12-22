import { MEDIA_PROCESSING_QUEUE, MEDIA_PROCESSING_TASK } from './processMedia'

interface MediaDoc {
  id: string
  filename: string
}

export interface RegenerateMediaOptions {
  batchSize?: number
  dryRun?: boolean
  logger?: (message: string) => void
  /** Only queue media whose last processing failed (e.g. a panorama that was too wide). */
  onlyFailed?: boolean
  runJobs?: boolean
  payload: {
    find: (args: any) => Promise<{ docs: unknown[]; totalDocs: number }>
    jobs: {
      queue: (args: any) => Promise<unknown>
      run?: (args: any) => Promise<unknown>
    }
    update: (args: any) => Promise<unknown>
  }
}

export interface RegenerateMediaResult {
  failed: number
  processed: number
  success: number
  totalDocs: number
}

export async function regenerateMedia({
  batchSize = 5,
  dryRun = false,
  logger,
  onlyFailed = false,
  payload,
  runJobs = false,
}: RegenerateMediaOptions): Promise<RegenerateMediaResult> {
  logger?.(onlyFailed ? 'Fetching media that failed processing...' : 'Fetching media documents...')

  const where = onlyFailed ? { processingStatus: { equals: 'failed' } } : undefined

  const { totalDocs } = await payload.find({
    collection: 'media',
    limit: 1,
    where,
  })

  logger?.(`Found ${totalDocs} media documents to process`)

  let processed = 0
  let failed = 0
  let page = 1
  const toQueue: MediaDoc[] = []

  // Collect first: queueing changes processingStatus, which would shift the
  // pages of a `failed` filter while we walk them.
  while (toQueue.length < totalDocs) {
    const { docs } = await payload.find({
      collection: 'media',
      limit: batchSize,
      page,
      where,
    })

    if (docs.length === 0) {
      break
    }

    toQueue.push(...(docs as MediaDoc[]))
    page++
  }

  for (const media of toQueue) {
    processed++
    const progress = `[${processed}/${totalDocs}]`

    try {
      logger?.(`${progress} Processing: ${media.filename}`)

      if (dryRun) {
        logger?.(`  Would regenerate sizes for: ${media.filename}`)
        continue
      }

      await payload.update({
        collection: 'media',
        id: media.id,
        data: {
          processingError: null,
          processingStatus: 'queued',
        },
      })

      await payload.jobs.queue({
        input: {
          mediaId: media.id,
        },
        queue: MEDIA_PROCESSING_QUEUE,
        task: MEDIA_PROCESSING_TASK,
      })

      logger?.('  Queued for regeneration')
    } catch (error) {
      logger?.(`  ERROR: ${error instanceof Error ? error.message : 'Unknown error'}`)
      failed++
    }
  }

  if (!dryRun && runJobs && payload.jobs.run) {
    logger?.('Running queued jobs...')
    await payload.jobs.run({
      limit: totalDocs,
      overrideAccess: true,
      queue: MEDIA_PROCESSING_QUEUE,
      sequential: true,
      silent: true,
    })
  }

  return {
    failed,
    processed,
    success: processed - failed,
    totalDocs,
  }
}
