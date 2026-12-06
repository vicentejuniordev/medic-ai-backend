import 'dotenv/config';
import { createDatabase } from '../src/lib/database.js';
import { loadConfig } from '../src/config/env.js';

const config = loadConfig();
const database = createDatabase(config.databaseUrl, config.databasePoolMax);
const topics = [
  { id: 'prevention', title: 'Prevenção de doenças', description: 'Pequenos cuidados, mais proteção.', question: 'Como posso prevenir doenças no dia a dia?', icon: 'shield', color: 'blue', sortOrder: 0 },
  { id: 'vaccines', title: 'Vacinação', description: 'Informação que ajuda a proteger.', question: 'Como saber se minhas vacinas estão em dia?', icon: 'syringe', color: 'violet', sortOrder: 1 },
  { id: 'habits', title: 'Hábitos saudáveis', description: 'Mais bem-estar na sua rotina.', question: 'Como começar a ter hábitos mais saudáveis?', icon: 'heart', color: 'teal', sortOrder: 2 },
  { id: 'nutrition', title: 'Alimentação', description: 'Boas escolhas começam aqui.', question: 'O que faz parte de uma alimentação saudável?', icon: 'apple', color: 'orange', sortOrder: 3 },
];
const resources = [
  { topicId: 'prevention', title: 'Saúde de A a Z', description: 'Explore informações educativas sobre saúde no portal do Ministério da Saúde.', url: 'https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/' },
  { topicId: 'vaccines', title: 'Entenda a vacinação', description: 'Consulte informações oficiais sobre vacinação.', url: 'https://www.gov.br/saude/pt-br/vacinacao' },
  { topicId: 'nutrition', title: 'Guia alimentar para a população brasileira', description: 'Conheça o guia oficial para escolhas alimentares no dia a dia.', url: 'https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_pop_bras.pdf' },
];
try {
  await database.$transaction(async tx => {
    for (const topic of topics) await tx.topic.upsert({ where: { id: topic.id }, create: topic, update: {} });
    for (const resource of resources) await tx.resource.upsert({ where: { url: resource.url }, create: resource, update: {} });
  }, { maxWait: 10000, timeout: 30000 });
  console.info('Seed concluído: 4 temas e 3 referências (rascunhos; revisão editorial pendente).');
} finally { await database.$disconnect(); }
