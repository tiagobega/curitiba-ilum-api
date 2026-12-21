export interface Repository<Entity, Id> {
  findById(id: Id): Promise<Entity | null>;
  save(entity: Entity): Promise<void>;
}

// Prefira portas com vocabulário do domínio a estender esta interface cegamente.
// Ex.: CustomerRepository.findActiveByDocument(document).
