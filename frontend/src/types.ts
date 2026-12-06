export interface Task {
  id: string
  title: string
  completed: boolean
  createdAt: string
  updatedAt: string
}

export type Filter = 'todas' | 'pendientes' | 'hechas'
