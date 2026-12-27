import { createSchematicRepository } from '../../src/schematics/repository.js'
import { createSchematicService } from '../../src/schematics/service.js'
import { createBlockRepository } from '../../src/blocks/repository.js'
import { createBlockService } from '../../src/blocks/service.js'
import { createImageRepository } from '../../src/images/repository.js'
import { createImageService } from '../../src/images/service.js'
import { validateCategory } from '../../src/categories.js'
import { replaceEmbeddedImages } from '../../src/images.js'
import { createImageStorage } from '../../src/images/quotas.js'
import { createDocumentStorage } from '../../src/document-storage/service.js'
import { createDocumentStorageRepository } from '../../src/document-storage/repository.js'

export function catalogService(q) {
  const transaction = action => action(q)
  const storage = createDocumentStorage({ repository: createDocumentStorageRepository(q), transaction })
  const imageStorage = createImageStorage({ q, transaction })
  const images = createImageService(createImageRepository(q), imageStorage)
  return createBlockService({
    blocks: createBlockRepository(q), transaction, storage, validateCategory,
    replaceEmbeddedImages: (yaml, kind, tx, options) => replaceEmbeddedImages(yaml, kind, tx, { ...options, storage: imageStorage }),
    attachImages: images.attach, schematics: createSchematicService(createSchematicRepository(q))
  })
}
