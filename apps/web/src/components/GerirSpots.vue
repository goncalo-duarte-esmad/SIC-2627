<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { mdiCloseCircle, mdiMapMarkerPlus, mdiMapMarkerRadius, mdiPencil, mdiRestore } from '@mdi/js'
import CardBox from '@/components/CardBox.vue'
import BaseIcon from '@/components/BaseIcon.vue'
import api from '@/api/axios'
import { mensagemDeErro } from '@/utils/erros'

const props = defineProps({ categorias: { type: Array, default: () => [] } })
const emit = defineEmits(['alterado'])

const spots = ref([])
const globais = ref(null)
const formGlobais = reactive({})
const aberto = ref(false)
const aGuardar = ref(false)
const erro = ref('')
const aviso = ref('')

const vazio = () => ({
  id_spot: null,
  localizacao: '',
  latitude: '',
  longitude: '',
  abertura: '09:00',
  fecho: '20:00',
})
const regrasVazias = () => ({
  ruido_max_db: '',
  duracao_max_min: '',
  observacoes: '',
  categorias_permitidas: [],
})
const form = reactive(vazio())
const regras = reactive(regrasVazias())
let regrasIniciais = ''

const categoriasAtivas = computed(() => props.categorias.filter((c) => c.ativa !== false))

const campo =
  'w-full rounded border border-gray-300 p-2 text-sm focus:border-teal-500 focus:ring focus:ring-teal-500/30 dark:bg-slate-700 dark:border-slate-600 dark:text-white'
const etiqueta = 'mb-1 block text-sm font-semibold text-gray-600 dark:text-gray-300'
const botaoIcone =
  'flex h-8 w-8 items-center justify-center rounded-lg transition-colors bg-gray-100 text-gray-600 hover:bg-teal-100 hover:text-teal-700 dark:bg-slate-700 dark:text-gray-300'

async function carregar() {
  const [resSpots, resRegras] = await Promise.all([
    api.get('/spots', { params: { inativos: true } }),
    api.get('/regras'),
  ])
  spots.value = resSpots.data.data
  globais.value = resRegras.data.data
  Object.assign(formGlobais, globais.value)
}

onMounted(async () => {
  try {
    await carregar()
  } catch (error) {
    erro.value = mensagemDeErro(error)
  }
})

// Corre uma operação, mostra o resultado e atualiza a lista.
async function executar(operacao, sucesso) {
  erro.value = ''
  aviso.value = ''
  aGuardar.value = true
  try {
    await operacao()
    await carregar()
    aviso.value = sucesso
    emit('alterado')
    return true
  } catch (error) {
    erro.value = mensagemDeErro(error)
    return false
  } finally {
    aGuardar.value = false
  }
}

function abrirNovo() {
  erro.value = aviso.value = ''
  Object.assign(form, vazio())
  Object.assign(regras, regrasVazias())
  regrasIniciais = JSON.stringify(regras)
  aberto.value = true
}

async function abrirEdicao(spot) {
  erro.value = aviso.value = ''
  try {
    const { data: efetivas } = (await api.get(`/spots/${spot.id_spot}/regras`)).data
    Object.assign(form, {
      id_spot: spot.id_spot,
      localizacao: spot.localizacao,
      latitude: Number(spot.latitude),
      longitude: Number(spot.longitude),
      abertura: spot.abertura.slice(0, 5),
      fecho: spot.fecho.slice(0, 5),
    })
    // A API devolve as regras já combinadas: um valor igual ao geral aparece vazio ("segue a geral").
    const propria = (nome) => (efetivas[nome] === globais.value[nome] ? '' : efetivas[nome])
    Object.assign(regras, {
      ruido_max_db: propria('ruido_max_db'),
      duracao_max_min: propria('duracao_max_min'),
      observacoes: efetivas.observacoes ?? '',
      categorias_permitidas: [...efetivas.categorias_permitidas],
    })
    regrasIniciais = JSON.stringify(regras)
    aberto.value = true
  } catch (error) {
    erro.value = mensagemDeErro(error)
  }
}

const ouNulo = (valor) => (valor === '' ? null : valor)

async function guardar() {
  const { id_spot, ...dados } = form
  const guardou = await executar(async () => {
    if (id_spot) await api.patch(`/spots/${id_spot}`, dados)
    // Fica com o ID: se as regras falharem, voltar a guardar não cria outro spot.
    else form.id_spot = (await api.post('/spots', dados)).data.data.id_spot

    if (JSON.stringify(regras) !== regrasIniciais) {
      await api.put(`/spots/${form.id_spot}/regras`, {
        ruido_max_db: ouNulo(regras.ruido_max_db),
        duracao_max_min: ouNulo(regras.duracao_max_min),
        observacoes: ouNulo(regras.observacoes.trim()),
        categorias_permitidas: regras.categorias_permitidas,
      })
    }
  }, 'Spot guardado com sucesso.')
  if (guardou) aberto.value = false
}

const desativar = (spot) =>
  confirm(`Desativar o spot "${spot.localizacao}"? Deixa de aceitar reservas novas.`) &&
  executar(() => api.delete(`/spots/${spot.id_spot}`), 'Spot desativado.')

const reativar = (spot) =>
  executar(() => api.patch(`/spots/${spot.id_spot}`, { ativo: true }), 'Spot reativado.')

const guardarGlobais = () =>
  executar(() => api.patch('/regras', { ...formGlobais }), 'Regras gerais atualizadas.')
</script>

<template>
  <section class="mt-16 mb-8">
    <div class="mb-4 flex items-center justify-between">
      <h2 class="flex items-center gap-2 font-semibold text-gray-700 dark:text-gray-200">
        <BaseIcon :path="mdiMapMarkerRadius" size="20" class="text-teal-500" />
        Spots e regras
      </h2>
      <button
        class="flex items-center gap-2 rounded bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        @click="abrirNovo"
      >
        <BaseIcon :path="mdiMapMarkerPlus" size="18" /> Novo spot
      </button>
    </div>

    <p
      v-if="erro && !aberto"
      role="alert"
      class="mb-4 rounded border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400"
    >
      {{ erro }}
    </p>
    <p
      v-if="aviso"
      role="status"
      class="mb-4 rounded border border-teal-500/20 bg-teal-500/10 p-3 text-sm text-teal-600 dark:text-teal-400"
    >
      {{ aviso }}
    </p>

    <CardBox class="mb-6 overflow-hidden shadow-xl dark:bg-slate-800" has-table>
      <div
        class="grid grid-cols-12 gap-2 bg-teal-600 p-4 text-sm font-bold tracking-wider text-white uppercase dark:bg-teal-700"
      >
        <div class="col-span-5 pl-2">Local</div>
        <div class="col-span-3">Horário</div>
        <div class="col-span-2">Estado</div>
        <div class="col-span-2 pr-2 text-right">Ações</div>
      </div>
      <div class="max-h-96 divide-y divide-gray-100 overflow-y-auto dark:divide-slate-700">
        <div
          v-for="spot in spots"
          :key="spot.id_spot"
          class="grid grid-cols-12 items-center gap-2 p-4 text-sm"
        >
          <div class="col-span-5 pl-2 font-semibold text-gray-800 dark:text-slate-200">
            {{ spot.localizacao }}
            <span class="font-normal text-gray-400">#{{ spot.id_spot }}</span>
          </div>
          <div class="col-span-3 text-gray-600 dark:text-slate-400">
            {{ spot.abertura.slice(0, 5) }} - {{ spot.fecho.slice(0, 5) }}
          </div>
          <div
            class="col-span-2"
            :class="spot.ativo ? 'text-teal-600 dark:text-teal-400' : 'text-gray-400'"
          >
            {{ spot.ativo ? 'Ativo' : 'Inativo' }}
          </div>
          <div class="col-span-2 flex justify-end gap-2 pr-2">
            <button :class="botaoIcone" title="Editar" @click="abrirEdicao(spot)">
              <BaseIcon :path="mdiPencil" size="16" />
            </button>
            <button v-if="spot.ativo" :class="botaoIcone" title="Desativar" @click="desativar(spot)">
              <BaseIcon :path="mdiCloseCircle" size="16" />
            </button>
            <button v-else :class="botaoIcone" title="Reativar" @click="reativar(spot)">
              <BaseIcon :path="mdiRestore" size="16" />
            </button>
          </div>
        </div>
        <div v-if="spots.length === 0" class="p-8 text-center text-sm text-slate-400">
          Nenhum spot registado de momento.
        </div>
      </div>
    </CardBox>

    <CardBox
      v-if="globais"
      class="shadow-xl dark:bg-slate-800"
      is-form
      @submit.prevent="guardarGlobais"
    >
      <h3 class="mb-4 font-semibold text-gray-700 dark:text-gray-200">
        Regras gerais (todos os spots)
      </h3>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          <span :class="etiqueta">Ruído máximo (dB)</span>
          <input v-model.number="formGlobais.ruido_max_db" type="number" min="30" max="120" required :class="campo" />
        </label>
        <label>
          <span :class="etiqueta">Duração mínima (min)</span>
          <input v-model.number="formGlobais.duracao_min_min" type="number" min="30" max="480" step="30" required :class="campo" />
        </label>
        <label>
          <span :class="etiqueta">Duração máxima (min)</span>
          <input v-model.number="formGlobais.duracao_max_min" type="number" min="30" max="480" step="30" required :class="campo" />
        </label>
        <label>
          <span :class="etiqueta">Antecedência (horas)</span>
          <input v-model.number="formGlobais.antecedencia_reserva_horas" type="number" min="0" max="720" required :class="campo" />
        </label>
      </div>
      <button
        type="submit"
        :disabled="aGuardar"
        class="mt-4 rounded bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
      >
        Guardar regras gerais
      </button>
    </CardBox>

    <Teleport to="body">
      <div
        v-if="aberto"
        class="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/50 p-4"
        @click.self="aberto = false"
      >
        <CardBox
          class="w-full max-w-lg bg-white shadow-2xl dark:bg-slate-800"
          is-form
          @submit.prevent="guardar"
        >
          <h3 class="mb-4 text-xl font-light tracking-widest text-teal-600 dark:text-teal-400">
            {{ form.id_spot ? `EDITAR SPOT #${form.id_spot}` : 'NOVO SPOT' }}
          </h3>
          <p
            v-if="erro"
            role="alert"
            class="mb-4 rounded border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400"
          >
            {{ erro }}
          </p>

          <div class="grid grid-cols-2 gap-4">
            <label class="col-span-2">
              <span :class="etiqueta">Local</span>
              <input v-model="form.localizacao" maxlength="255" required :class="campo" />
            </label>
            <label>
              <span :class="etiqueta">Latitude</span>
              <input v-model.number="form.latitude" type="number" step="any" min="-90" max="90" placeholder="41.14850" required :class="campo" />
            </label>
            <label>
              <span :class="etiqueta">Longitude</span>
              <input v-model.number="form.longitude" type="number" step="any" min="-180" max="180" placeholder="-8.60629" required :class="campo" />
            </label>
            <label>
              <span :class="etiqueta">Abertura</span>
              <input v-model="form.abertura" type="time" step="1800" required :class="campo" />
            </label>
            <label>
              <span :class="etiqueta">Fecho</span>
              <input v-model="form.fecho" type="time" step="1800" required :class="campo" />
            </label>
          </div>

          <h4 class="mt-6 mb-1 font-semibold text-gray-700 dark:text-gray-200">Regras deste spot</h4>
          <p class="mb-3 text-xs text-gray-500 dark:text-gray-400">
            Um campo vazio segue a regra geral.
          </p>
          <div class="grid grid-cols-2 gap-4">
            <label>
              <span :class="etiqueta">Ruído máximo (dB)</span>
              <input v-model.number="regras.ruido_max_db" type="number" min="30" max="120" :placeholder="globais?.ruido_max_db" :class="campo" />
            </label>
            <label>
              <span :class="etiqueta">Duração máxima (min)</span>
              <input v-model.number="regras.duracao_max_min" type="number" min="30" :max="globais?.duracao_max_min" step="30" :placeholder="globais?.duracao_max_min" :class="campo" />
            </label>
            <label class="col-span-2">
              <span :class="etiqueta">Observações</span>
              <textarea v-model="regras.observacoes" maxlength="500" rows="2" :class="campo"></textarea>
            </label>
            <fieldset class="col-span-2">
              <legend :class="etiqueta">Artes permitidas (nenhuma escolhida = todas)</legend>
              <label
                v-for="categoria in categoriasAtivas"
                :key="categoria.categoria_id"
                class="flex items-center gap-2 py-1 text-sm text-gray-600 dark:text-gray-300"
              >
                <input v-model="regras.categorias_permitidas" type="checkbox" :value="categoria.categoria_id" class="rounded text-teal-600" />
                {{ categoria.nome_categoria }}
              </label>
            </fieldset>
          </div>

          <div class="mt-6 flex justify-end gap-3">
            <button
              type="button"
              class="rounded border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 dark:border-slate-600 dark:text-gray-400 dark:hover:bg-slate-700"
              @click="aberto = false"
            >
              Fechar
            </button>
            <button
              type="submit"
              :disabled="aGuardar"
              class="rounded bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              Guardar
            </button>
          </div>
        </CardBox>
      </div>
    </Teleport>
  </section>
</template>
