import { request } from './client'
import type { Booking, BookingStatus, EquipmentCode, Meta, Room, RoomInput, RoomSchedule, TokenResponse, User } from './types'

export interface RoomFilters {
  q?: string
  min_capacity?: number
  equipment?: EquipmentCode[]
  include_inactive?: boolean
}

export interface BookingInput {
  room_id: number
  title: string
  // local time without offset, like "2026-12-16T10:00"
  start_time: string
  end_time: string
}

export const api = {
  meta: () => request<Meta>('/api/meta'),

  register: (data: { email: string; password: string; full_name: string }) =>
    request<User>('/api/auth/register', { method: 'POST', body: data }),
  login: (data: { email: string; password: string }) =>
    request<TokenResponse>('/api/auth/login', { method: 'POST', body: data }),
  me: () => request<User>('/api/auth/me'),

  rooms: (filters: RoomFilters = {}) => request<Room[]>('/api/rooms', { query: { ...filters } }),
  room: (id: number) => request<Room>(`/api/rooms/${id}`),
  schedule: (id: number, date: string) => request<RoomSchedule>(`/api/rooms/${id}/schedule`, { query: { date } }),
  availableRooms: (q: { start: string; end: string; min_capacity?: number; equipment?: EquipmentCode[] }) =>
    request<Room[]>('/api/rooms/available', { query: q }),
  createRoom: (data: RoomInput) => request<Room>('/api/rooms', { method: 'POST', body: data }),
  updateRoom: (id: number, data: Partial<RoomInput> & { is_active?: boolean }) =>
    request<Room>(`/api/rooms/${id}`, { method: 'PATCH', body: data }),
  deactivateRoom: (id: number) => request<void>(`/api/rooms/${id}`, { method: 'DELETE' }),

  createBooking: (data: BookingInput) => request<Booking>('/api/bookings', { method: 'POST', body: data }),
  myBookings: (scope: 'upcoming' | 'past' | 'all') => request<Booking[]>('/api/bookings/my', { query: { scope } }),
  cancelBooking: (id: number) => request<Booking>(`/api/bookings/${id}/cancel`, { method: 'POST' }),
  adminBookings: (q: { date?: string; room_id?: number; status?: BookingStatus }) =>
    request<Booking[]>('/api/admin/bookings', { query: q }),
}
