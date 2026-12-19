export type Role = 'user' | 'admin'

export type EquipmentCode = 'projector' | 'whiteboard' | 'computers' | 'video_conference' | 'sound_system'

export type BookingStatus = 'active' | 'cancelled'

export interface User {
  id: number
  email: string
  full_name: string
  role: Role
  created_at: string
}

export interface TokenResponse {
  access_token: string
  token_type: 'bearer'
  expires_in: number
  user: User
}

export interface Room {
  id: number
  name: string
  building: string
  floor: number
  capacity: number
  equipment: EquipmentCode[]
  description: string | null
  is_active: boolean
}

export interface RoomInput {
  name: string
  building: string
  floor: number
  capacity: number
  equipment: EquipmentCode[]
  description: string | null
}

// время приходит в таймзоне сервиса, например "2026-12-16T10:00:00+03:00"
export interface Booking {
  id: number
  room_id: number
  room_name: string
  user_id: number
  user_name: string
  title: string
  start_time: string
  end_time: string
  status: BookingStatus
  created_at: string
  cancelled_at: string | null
}

export interface RoomSchedule {
  room: Room
  date: string
  day_start: string
  day_end: string
  bookings: Booking[]
}

export interface Meta {
  timezone: string
  today: string
  work_day_start_hour: number
  work_day_end_hour: number
  min_booking_minutes: number
  max_booking_minutes: number
  booking_step_minutes: number
  max_days_ahead: number
  equipment: { value: EquipmentCode; label: string }[]
}
