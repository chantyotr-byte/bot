const { SlashCommandBuilder, PermissionsBitField } = require('discord.js');
const axios = require('axios');

const API_URL = process.env.API_URL || 'http://localhost:3000/api';

module.exports = {
    data: new SlashCommandBuilder()
        .setName('level')
        .setDescription('Gerencia o sistema de nivelamento (XP)')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
        .addSubcommand(subcommand =>
            subcommand
                .setName('toggle')
                .setDescription('Liga ou desliga o sistema de XP neste servidor')),
    
    async execute(interaction) {
        const guildId = interaction.guild.id;

        try {
            const response = await axios.get(`${API_URL}/guilds/${guildId}`);
            let config = response.data;
            if (config.error) {
                 config = { welcome_channel: null, welcome_message: null, leveling_enabled: 0, ticket_category: null, ticket_mod_role: null };
            }

            // Alternar valor
            const newState = config.leveling_enabled ? 0 : 1;
            config.leveling_enabled = newState;
            
            await axios.post(`${API_URL}/guilds/${guildId}`, config);
            
            const stateText = newState ? 'LIGADO' : 'DESLIGADO';
            await interaction.reply({ content: `O sistema de nivelamento foi **${stateText}** neste servidor.`, ephemeral: true });
        } catch (error) {
            console.error(error);
            await interaction.reply({ content: 'Erro ao salvar as configurações.', ephemeral: true });
        }
    },
};
