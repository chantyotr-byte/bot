const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');
const axios = require('axios');

const API_URL = process.env.API_URL || 'http://localhost:3000/api';

module.exports = {
    data: new SlashCommandBuilder()
        .setName('reactionrole')
        .setDescription('Adiciona um cargo a uma reação (emoji)')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
        .addStringOption(option => 
            option.setName('message_id')
                .setDescription('O ID da mensagem que receberá a reação')
                .setRequired(true))
        .addStringOption(option =>
            option.setName('emoji')
                .setDescription('O emoji que as pessoas vão clicar (ex: 👍)')
                .setRequired(true))
        .addRoleOption(option =>
            option.setName('role')
                .setDescription('O cargo que será dado')
                .setRequired(true)),
    
    async execute(interaction) {
        const messageId = interaction.options.getString('message_id');
        const emoji = interaction.options.getString('emoji');
        const role = interaction.options.getRole('role');
        const guildId = interaction.guild.id;

        try {
            const message = await interaction.channel.messages.fetch(messageId).catch(() => null);
            if (!message || message.guildId !== guildId) {
                return interaction.reply({
                    content: 'Não encontrei essa mensagem neste canal. Execute `/reactionrole` no mesmo canal da mensagem e confira o ID.',
                    ephemeral: true
                });
            }

            const customEmoji = emoji.match(/^<a?:\w+:(\d+)>$/);
            const emojiKey = customEmoji ? customEmoji[1] : emoji;

            await message.react(emoji);

            await axios.post(`${API_URL}/reaction-roles`, {
                guild_id: guildId,
                message_id: messageId,
                emoji: emojiKey,
                role_id: role.id
            });

            await interaction.reply({
                content: `Pronto! Quem reagir com ${emoji} receberá o cargo **${role.name}**. O cargo será removido quando a reação for retirada.`,
                ephemeral: true
            });
        } catch (error) {
            console.error(error);
            await interaction.reply({
                content: 'Erro ao configurar o cargo por reação. Confira as permissões do bot e se ele pode adicionar reações e gerenciar esse cargo.',
                ephemeral: true
            });
        }
    },
};
