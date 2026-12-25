// Entrada por mensagens, equivalente aos controllers no HTTP: traduz o evento e chama o serviço.
import { validationError } from '@spotlight/common'
import * as notificacaoService from '../services/notificacao.service.js'

const LICENCA = {
  pendente: 'A tua licença voltou a aguardar aprovação.',
  aprovada: 'A tua licença foi aprovada. Já podes reservar.',
  rejeitada: 'A tua licença foi rejeitada.',
  revogada: 'A tua licença foi revogada.',
}

const MENSAGENS = {
  'licenca.decidida': ({ dados, id }) => ({
    tipo: 'licenca',
    mensagem: LICENCA[dados.estado_licenca] + (dados.motivo ? ` Motivo: ${dados.motivo}` : ''),
    referencia: `evento:${id}`,
  }),
  'penalizacao.aplicada': ({ dados }) => ({
    tipo: 'penalizacao',
    mensagem:
      (dados.tipo === 'suspensao'
        ? `Licença suspensa até ${dados.suspensa_ate}.`
        : 'Recebeste um aviso.') + ` ${dados.motivo}`,
    // A mesma referência do pedido REST: por um caminho ou pelo outro, só há uma notificação.
    referencia: `penalizacao:${dados.id_penalizacao}`,
  }),
}

export async function notificarArtista(evento) {
  const compor = MENSAGENS[evento.tipo]
  if (!compor) throw validationError({ tipo: [`Evento sem notificação: ${evento.tipo}.`] })
  const { mensagem, ...resto } = compor(evento)
  await notificacaoService.registarExterna({
    id_artista: evento.dados.id_artista,
    mensagem: mensagem.slice(0, 500),
    ...resto,
  })
}
