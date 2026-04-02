// ========== ДЕЙСТВИЯ В ДУЭЛИ ==========
else if (cbData.startsWith('aim_') || cbData.startsWith('break_') || cbData.startsWith('shoot_')) {
  const [action, duelId] = cbData.split('_');
  const duel = duels[duelId];
  
  if (!duel || duel.status !== 'active') {
    await answerCallback(callback.id, '❌ Дуэль уже закончена или не существует');
    // Не удаляем сообщение – просто информируем
    return res.status(200).json({ ok: true });
  }
  
  if (duel.turn !== userId) {
    const waitingName = duel.turn === duel.player1Id ? duel.player1Name : duel.player2Name;
    await answerCallback(callback.id, `⏳ Сейчас ход ${waitingName}!`);
    return res.status(200).json({ ok: true });
  }
  
  // Защита от двойного нажатия
  if (duel.processing) {
    await answerCallback(callback.id, '⏳ Действие уже обрабатывается');
    return res.status(200).json({ ok: true });
  }
  duel.processing = true;
  
  const isPlayer1 = (userId === duel.player1Id);
  let resultText = '';
  let duelEnded = false;
  
  // 1. ПРИЦЕЛИТЬСЯ
  if (action === 'aim') {
    let aimBonus = isPlayer1 ? duel.aim1 : duel.aim2;
    if (aimBonus >= 50) {
      delete duel.processing;
      await answerCallback(callback.id, '🎯 Уже максимальный прицел!');
      return res.status(200).json({ ok: true });
    }
    aimBonus += 10;
    if (isPlayer1) duel.aim1 = aimBonus;
    else duel.aim2 = aimBonus;
    resultText = `🎯 ${username} прицелился! +10% к шансу. Теперь шанс: ${20 + aimBonus}%`;
    duel.turn = isPlayer1 ? duel.player2Id : duel.player1Id;
  }
  
  // 2. СБИТЬ ПРИЦЕЛ
  else if (action === 'break') {
    if (isPlayer1) {
      duel.aim2 = 0;
      resultText = `🔫 ${username} сбил прицел у ${duel.player2Name}! Шанс ${duel.player2Name} вернулся к 20%`;
    } else {
      duel.aim1 = 0;
      resultText = `🔫 ${username} сбил прицел у ${duel.player1Name}! Шанс ${duel.player1Name} вернулся к 20%`;
    }
    duel.turn = isPlayer1 ? duel.player2Id : duel.player1Id;
  }
  
  // 3. ВЫСТРЕЛИТЬ
  else if (action === 'shoot') {
    const aimBonus = isPlayer1 ? duel.aim1 : duel.aim2;
    const hitChance = 20 + aimBonus;
    const hit = Math.random() * 100 < hitChance;
    
    const targetId = isPlayer1 ? duel.player2Id : duel.player1Id;
    const targetName = isPlayer1 ? duel.player2Name : duel.player1Name;
    const shooterName = username;
    
    // Сбрасываем прицел стрелявшего ПОСЛЕ выстрела (всегда)
    if (isPlayer1) duel.aim1 = 0;
    else duel.aim2 = 0;
    
    let data = await loadData();
    if (!data.users) data.users = {};
    
    if (hit) {
      let targetData = data.users[targetId] || { balance: 0, username: targetName };
      let shooterData = data.users[userId] || { balance: 0, username: shooterName };
      
      resultText = `💥 *ПОПАДАНИЕ!* 💥\n\n${shooterName} попал в ${targetName}!\n`;
      
      if (targetData.balance < 3) {
        targetData.mutedUntil = Math.floor(Date.now() / 1000) + 60;
        targetData.balance = 0;
        resultText += `😵 У ${targetName} не было 3 мыла! Он получил МУТ на 1 минуту!`;
      } else {
        targetData.balance -= 3;
        shooterData.balance += 3;
        resultText += `🧼 ${shooterName} забрал 3 мыла!\n📊 ${shooterName}: ${shooterData.balance} 🧼\n📊 ${targetName}: ${targetData.balance} 🧼`;
      }
      
      resultText += `\n\n🏆 *ПОБЕДИТЕЛЬ: ${shooterName}* 🏆`;
      
      data.users[targetId] = targetData;
      data.users[userId] = shooterData;
      await saveData(data);
      
      duelEnded = true;
      delete duels[duelId];
    } else {
      resultText = `💨 *ПРОМАХ!* 💨\n\n${shooterName} промахнулся! Прицел сброшен.`;
      duel.turn = isPlayer1 ? duel.player2Id : duel.player1Id;
    }
  }
  
  delete duel.processing;
  
  if (duelEnded) {
    await editMessage(BOT_TOKEN, chatId, messageId, resultText, null);
    await answerCallback(callback.id, resultText.includes('ПОПАДАНИЕ') ? '💥 Ты победил!' : '❌ Ты проиграл');
  } else {
    const nextPlayerId = duel.turn;
    const nextPlayerName = nextPlayerId === duel.player1Id ? duel.player1Name : duel.player2Name;
    const nextAim = nextPlayerId === duel.player1Id ? duel.aim1 : duel.aim2;
    
    const keyboard = {
      inline_keyboard: [
        [
          { text: `🎯 ПРИЦЕЛИТЬСЯ (+10%) [${nextAim}/50]`, callback_data: `aim_${duelId}` },
          { text: `🔫 СБИТЬ ПРИЦЕЛ`, callback_data: `break_${duelId}` }
        ],
        [
          { text: `💥 ВЫСТРЕЛИТЬ (${20 + nextAim}%)`, callback_data: `shoot_${duelId}` }
        ]
      ]
    };
    
    await editMessage(BOT_TOKEN, chatId, messageId,
      `⚔️ *ДУЭЛЬ!* ⚔️\n\n${duel.player1Name} VS ${duel.player2Name}\n\n${resultText}\n\n🎯 Шанс ${nextPlayerName}: ${20 + nextAim}%\n💰 Ставка: 3 мыла\n\n👉 *ХОД: ${nextPlayerName}*`,
      keyboard
    );
    await answerCallback(callback.id, '✅ Ход передан');
  }
}