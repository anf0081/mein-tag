// Feste Texte, die der Server selbst schreibt (Benachrichtigungen, Hinweise im Chat), in der eingestellten Sprache.
const T = {
  'Erinnerung': { es: 'Recordatorio', fr: 'Rappel', it: 'Promemoria', en: 'Reminder', pt: 'Lembrete' },
  'Fokus-Check': { es: 'Control de foco', fr: 'Point concentration', it: 'Check focus', en: 'Focus check', pt: 'Verificação de foco' },
  'Wie läuft es? Tippe zum Antworten.': { es: '¿Qué tal va? Toca para responder.', fr: 'Comment ça va ? Touche pour répondre.', it: 'Come va? Tocca per rispondere.', en: 'How is it going? Tap to reply.', pt: 'Como está a correr? Toca para responder.' },
  'Jetzt dran': { es: 'Ahora toca', fr: 'Maintenant', it: 'Ora tocca a', en: 'Up now', pt: 'Agora' },
  'Heute fällig': { es: 'Vence hoy', fr: 'À faire aujourd’hui', it: 'Scade oggi', en: 'Due today', pt: 'Para hoje' },
  'Überfällig': { es: 'Atrasado', fr: 'En retard', it: 'In ritardo', en: 'Overdue', pt: 'Atrasado' },
  'überfällig': { es: 'atrasado', fr: 'en retard', it: 'in ritardo', en: 'overdue', pt: 'atrasado' },
  'Abend-Check-in': { es: 'Repaso de la tarde', fr: 'Bilan du soir', it: 'Check-in serale', en: 'Evening check-in', pt: 'Check-in da noite' },
  'Wie war dein Tag? Tippe zum Öffnen.': { es: '¿Qué tal tu día? Toca para abrir.', fr: 'Comment s’est passée ta journée ? Touche pour ouvrir.', it: 'Com’è andata la giornata? Tocca per aprire.', en: 'How was your day? Tap to open.', pt: 'Como foi o teu dia? Toca para abrir.' },
  'Deine Woche': { es: 'Tu semana', fr: 'Ta semaine', it: 'La tua settimana', en: 'Your week', pt: 'A tua semana' },
  'Kurze Wochenplanung. Tippe zum Öffnen.': { es: 'Planificación semanal rápida. Toca para abrir.', fr: 'Petite planification de la semaine. Touche pour ouvrir.', it: 'Breve pianificazione settimanale. Tocca per aprire.', en: 'Quick weekly planning. Tap to open.', pt: 'Planeamento semanal rápido. Toca para abrir.' },
  'Warnung': { es: 'Aviso', fr: 'Alerte', it: 'Allerta', en: 'Warning', pt: 'Aviso' },
  'Unwetterwarnung': { es: 'Aviso meteorológico', fr: 'Alerte météo', it: 'Allerta meteo', en: 'Weather warning', pt: 'Aviso meteorológico' },
  'weitere': { es: 'más', fr: 'autres', it: 'altre', en: 'more', pt: 'mais' },
  'und': { es: 'y', fr: 'et', it: 'e', en: 'and', pt: 'e' },
  'Guten Morgen': { es: 'Buenos días', fr: 'Bonjour', it: 'Buongiorno', en: 'Good morning', pt: 'Bom dia' },
  'Dein Tagesplan ist da. Tippe zum Öffnen.': { es: 'Tu plan del día está listo. Toca para abrir.', fr: 'Ton programme du jour est prêt. Touche pour ouvrir.', it: 'Il tuo piano della giornata è pronto. Tocca per aprire.', en: 'Your day plan is ready. Tap to open.', pt: 'O teu plano do dia está pronto. Toca para abrir.' },
  'Benachrichtigungen funktionieren.': { es: 'Las notificaciones funcionan.', fr: 'Les notifications fonctionnent.', it: 'Le notifiche funzionano.', en: 'Notifications are working.', pt: 'As notificações funcionam.' },
  'Mir fehlt noch ein API-Schlüssel. Trag ihn unter „Über dich → KI“ ein, dann kann es losgehen.': { es: 'Todavía me falta una clave de API. Añádela en «Sobre ti → IA» y empezamos.', fr: 'Il me manque encore une clé API. Ajoute-la dans « À propos de toi → IA » et on peut commencer.', it: 'Mi manca ancora una chiave API. Aggiungila in «Su di te → IA» e possiamo iniziare.', en: 'I still need an API key. Add it under “About you → AI” and we can get started.', pt: 'Ainda me falta uma chave de API. Adiciona-a em «Sobre ti → IA» e podemos começar.' },
};
/** Übersetzer für die Sprache aus dem Profil. */
export const L = (state) => (de) => T[de]?.[state?.profile?.language] ?? (state?.profile?.language === 'de' ? de : T[de]?.en ?? de);
