const { Events } = require('discord.js');
const logger = require('../utility/logger');
const config = require('../utility/config');
const { isTrackingWindow, getMinutesIntoShow, getETDateString } = require('../utility/topMessages');
const specialGreetingsDB = require('../db/specialGreetings');
const { topMessagesSettingsDB } = require('../db/topMessages');

const GIF_URL = 'https://klipy.com/gifs/dropout-game-changers';
const REPLY_DELAY_MS = 2000;
// Only reply if the special user's first message of the night comes at least this many
// minutes after the 9pm ET show start.
const LATE_THRESHOLD_MINUTES = 60;

module.exports = {
  name: Events.MessageCreate,
  once: false,
  async execute(message) {
    if (message.author.id !== config.specialUserID) return;
    if (message.channelId !== config.generalID) return;
    if (!isTrackingWindow()) return;

    try {
      if (!await topMessagesSettingsDB.isEnabled(message.guildId)) return;

      const isFirstTonight = await specialGreetingsDB.markGreetedIfFirst(message.guildId, message.author.id, getETDateString());
      if (!isFirstTonight) return;

      // Checked after marking on purpose: an on-time first message still claims tonight's
      // slot, so a later message can't get them the "you're late" GIF.
      if (getMinutesIntoShow(message.createdAt) < LATE_THRESHOLD_MINUTES) return;

      await new Promise(resolve => setTimeout(resolve, REPLY_DELAY_MS));
      await message.reply(GIF_URL);
    }
    catch (error) {
      logger.error(`Special user greeting failed: ${error.stack || error}`);
    }
  },
};
