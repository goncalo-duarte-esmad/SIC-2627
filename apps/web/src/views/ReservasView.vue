<script setup>
import { computed, ref } from 'vue'
import Navbar from '@/components/NavBar.vue' // Importação do novo componente
import SectionMain from '@/components/SectionMain.vue'
import ReservasList from '@/components/ReservasList.vue'
import { useRoute } from 'vue-router'
import api from '@/api/axios'

const reservations = ref([])
const nome_artista = ref(null)
const route = useRoute()
const spots = ref([])
const getReservations = async () => {
  const id_artista=route.params.id_artista
  try {
    const { data } = await api.get(`/reservas/artista/${id_artista}`)
    reservations.value = data.data
  } catch (error) {
    console.error('Error fetching reservations:', error)
  }
}
const getSpots = async () => {
  try{
    const { data } = await api.get('/spots')
    spots.value = data.data

  } catch (error) {
    console.error('Error fetching spots:', error)
  }
}

const reservationsWithLocal = computed(() => {
  return reservations.value.map(reserva => {
    const spot = spots.value.find(
      s => s.id_spot === reserva.id_spot
    )

    return {
      ...reserva,
      spot_local: spot?.localizacao ?? reserva.spot_local
    }
  })
})
const getArtistaById = async () => {
  const id_artista=route.params.id_artista
  try {
    const { data } = await api.get(`/artistas/${id_artista}`)
    nome_artista.value = data.data.nome_utilizador
  } catch (error) {
    console.error('Error fetching artist:', error)
  }
}
getReservations()
getArtistaById()
getSpots()


</script>

<template>
  <SectionMain class="min-h-screen bg-[#f5f0e6] transition-colors dark:bg-slate-900">
    <Navbar />
    <h2 class="text-2xl font-regular tracking-widest text-teal-600 dark:text-teal-400">Reservas for {{ nome_artista }}</h2>

    <ReservasList :reservations="reservationsWithLocal" />

  </SectionMain>
</template>
