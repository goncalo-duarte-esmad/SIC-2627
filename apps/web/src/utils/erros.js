// A API responde aos erros com { error, details: { campo: [mensagens] } }.
export function mensagemDeErro(error, porOmissao = 'Não foi possível concluir a operação.') {
  if (!error.response) return 'Erro de ligação ao servidor.'
  const { details, error: descricao } = error.response.data ?? {}
  if (typeof details === 'string') return details
  const mensagens = Object.values(details ?? {}).flat().filter(Boolean)
  return mensagens.join(' | ') || descricao || porOmissao
}
