import router from '@adonisjs/core/services/router'

import { middleware } from '#start/kernel'

const KnowledgeDocumentIngestionController = () =>
  import('#controllers/knowledge_documents/ingestion_controller')
const KnowledgeDocumentsController = () =>
  import('#controllers/knowledge_documents/knowledge_documents_controller')

export function registerAiKnowledgeRoutes() {
  router
    .group(() => {
      router.get('knowledge-documents', [KnowledgeDocumentsController, 'index'])
    })
    .prefix('system')
    .use(middleware.auth())
    .use(middleware.permission(['knowledge:read']))

  router
    .group(() => {
      router.post('knowledge-documents/metadata-preview', [
        KnowledgeDocumentIngestionController,
        'metadataPreview',
      ])
      router.post('knowledge-documents', [KnowledgeDocumentIngestionController, 'store'])
      router.post('knowledge-documents/batch', [KnowledgeDocumentIngestionController, 'storeBatch'])
      router.put('knowledge-documents/:id', [KnowledgeDocumentsController, 'update'])
      router.post('knowledge-documents/:id/reindex', [KnowledgeDocumentsController, 'reindex'])
      router.delete('knowledge-documents/:id', [KnowledgeDocumentsController, 'destroy'])
    })
    .prefix('system')
    .use(middleware.auth())
    .use(middleware.permission(['knowledge:manage']))
}
