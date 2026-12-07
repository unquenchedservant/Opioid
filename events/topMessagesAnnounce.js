const { Events, ThreadAutoArchiveDuration } = require('discord.js');
const logger = require('../utility/logger');
const Scheduler = require('../utility/scheduler');
const config = require('../utility/config');
const { getETDateString, getETPreviousYearMonth, getMonthLabel, formatEpisodeDate } = require('../utility/topMessages');
const { topMessagesSettingsDB, topMessagesCountDB } = require('../db/topMessages');

function formatLeaderboard(title, rows) {
  let msg = `${title}\n`;
  rows.forEach(({ userId, count }, index) => {
    msg += `${index + 1}. <@${userId}> — ${count} message${count === 1 ? '' : 's'}\n`;
  });
  msg += '\nWant to see your own stats over the last 10 episodes? Use `/activity stats`';
  return msg;
}

// Posts to the announcements channel with a discussion thread attached, so @everyone only
// needs "Send Messages in Threads" there -- not "Send Messages" in the channel itself.
// Thread failures are logged rather than thrown: the leaderboard already went out either way.
async function announceWithThread(client, content, threadName) {
  const annCh = await client.channels.fetch(config.announcementsID);
  const announcement = await annCh.send({ content });

  try {
    await announcement.startThread({
      name: threadName,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
    });
  }
  catch (error) {
    logger.error(`Failed to create "${threadName}" discussion thread: ${error.stack || error}`);
  }
}

async function handleNightlyAnnounce(client) {
  logger.info('Handling nightly top messages announcement');

  if (!await topMessagesSettingsDB.isEnabled(config.guildID)) {
    logger.info('Top messages announcement is disabled, skipping');
    return;
  }

  const displayCount = await topMessagesSettingsDB.getDisplayCount(config.guildID);
  const showDate = getETDateString(new Date(Date.now() - 60 * 60 * 1000));
  const top = await topMessagesCountDB.getTopForDate(config.guildID, showDate, displayCount);
  if (top.length === 0) {
    logger.info('No messages tracked tonight, skipping top messages announcement');
    return;
  }

  await announceWithThread(client, formatLeaderboard('Tonight\'s top chatters:', top), `Top chatters — ${formatEpisodeDate(showDate)}`);
}

async function handleMonthlyAnnounce(client) {
  logger.info('Handling monthly top messages announcement');

  const displayCount = await topMessagesSettingsDB.getDisplayCount(config.guildID);
  const yearMonth = getETPreviousYearMonth();
  const top = await topMessagesCountDB.getTopForMonth(config.guildID, yearMonth, displayCount);
  if (top.length === 0) {
    logger.info('No messages tracked last month, skipping monthly top messages announcement');
    return;
  }

  await announceWithThread(client, formatLeaderboard('This month\'s top chatters:', top), `Top chatters — ${getMonthLabel(yearMonth)}`);
}

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    const scheduler = new Scheduler(client);

    // Fires at midnight ET rolling into Saturday (6) and Sunday (0) -- right as the Fri/Sat
    // 9pm-12am tracking window ends. handleNightlyAnnounce steps back an hour to get the
    // show's date, since "now" is already the next calendar day.
    scheduler.scheduleDaily(async () => {
      await handleNightlyAnnounce(client);
    }, '0 0 * * 6,0', { timezone: 'America/New_York' });

    // Fires just after midnight ET on the 1st of each month, reporting on the month that
    // just ended. Not gated by the enable/disable toggle -- that only suppresses a single
    // night's tracking/announcement (e.g. "no show tonight"), not the whole feature.
    scheduler.scheduleDaily(async () => {
      await handleMonthlyAnnounce(client);
    }, '5 0 1 * *', { timezone: 'America/New_York' });
  },
};
